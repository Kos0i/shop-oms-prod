import { MongoClient, type Db } from 'mongodb';
import type { Product, ProductPatch, Reservation } from './domain.js';

/** Паттерн Repository: бизнес-логика не знает, где хранятся данные. */
export interface ProductRepository {
  insert(p: Product): Promise<void>;
  findById(id: string): Promise<Product | null>;
  findBySku(sku: string): Promise<Product | null>;
  list(filter: { search?: string; lowStockOnly?: boolean }): Promise<Product[]>;
  update(id: string, patch: ProductPatch): Promise<Product | null>;
  /**
   * Атомарно меняет остаток на delta. Для delta < 0 операция выполняется,
   * только если остаток не станет отрицательным (иначе возвращает null).
   */
  adjustStock(id: string, delta: number): Promise<Product | null>;
}

export interface ReservationRepository {
  findByOrderId(orderId: string): Promise<Reservation | null>;
  insert(r: Reservation): Promise<void>;
  markReleased(orderId: string): Promise<void>;
}

export interface Repositories {
  products: ProductRepository;
  reservations: ReservationRepository;
  close(): Promise<void>;
}

/* ------------------------- in-memory (разработка, тесты) ------------------------- */

export function createMemoryRepositories(): Repositories {
  const products = new Map<string, Product>();
  const reservations = new Map<string, Reservation>();
  const now = () => new Date().toISOString();
  return {
    products: {
      async insert(p) { products.set(p.id, { ...p }); },
      async findById(id) { const p = products.get(id); return p ? { ...p } : null; },
      async findBySku(sku) { return [...products.values()].find((p) => p.sku === sku) ?? null; },
      async list({ search, lowStockOnly }) {
        const q = search?.toLowerCase();
        return [...products.values()]
          .filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
          .filter((p) => !lowStockOnly || p.stock <= p.reorderLevel)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((p) => ({ ...p }));
      },
      async update(id, patch) {
        const p = products.get(id);
        if (!p) return null;
        Object.assign(p, patch, { updatedAt: now() });
        return { ...p };
      },
      async adjustStock(id, delta) {
        const p = products.get(id);
        if (!p || p.stock + delta < 0) return null;
        p.stock += delta;
        p.updatedAt = now();
        return { ...p };
      },
    },
    reservations: {
      async findByOrderId(orderId) { return reservations.get(orderId) ?? null; },
      async insert(r) { reservations.set(r.orderId, { ...r }); },
      async markReleased(orderId) {
        const r = reservations.get(orderId);
        if (r) r.status = 'RELEASED';
      },
    },
    async close() {},
  };
}

/* ------------------------------------ MongoDB ------------------------------------ */

const toDoc = <T extends { id: string }>({ id, ...rest }: T) => ({ _id: id, ...rest });
const fromDoc = <T>(d: any): T => {
  const { _id, ...rest } = d;
  return { id: _id, ...rest } as T;
};
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function createMongoRepositories(url: string, dbName = 'inventory'): Promise<Repositories> {
  const client = new MongoClient(url);
  await client.connect();
  const db: Db = client.db(dbName);
  const pc = db.collection<any>('products');
  const rc = db.collection<any>('reservations');
  await pc.createIndex({ sku: 1 }, { unique: true });
  await rc.createIndex({ orderId: 1 }, { unique: true });

  return {
    products: {
      async insert(p) { await pc.insertOne(toDoc(p)); },
      async findById(id) { const d = await pc.findOne({ _id: id }); return d ? fromDoc<Product>(d) : null; },
      async findBySku(sku) { const d = await pc.findOne({ sku }); return d ? fromDoc<Product>(d) : null; },
      async list({ search, lowStockOnly }) {
        const filter: Record<string, unknown> = {};
        if (search) {
          const re = { $regex: escapeRegex(search), $options: 'i' };
          filter.$or = [{ name: re }, { sku: re }];
        }
        if (lowStockOnly) filter.$expr = { $lte: ['$stock', '$reorderLevel'] };
        return (await pc.find(filter).sort({ name: 1 }).toArray()).map((d) => fromDoc<Product>(d));
      },
      async update(id, patch) {
        const d = await pc.findOneAndUpdate(
          { _id: id },
          { $set: { ...patch, updatedAt: new Date().toISOString() } },
          { returnDocument: 'after' },
        );
        return d ? fromDoc<Product>(d) : null;
      },
      async adjustStock(id, delta) {
        // условие stock >= |delta| проверяется и применяется одной атомарной операцией
        const filter = delta < 0 ? { _id: id, stock: { $gte: -delta } } : { _id: id };
        const d = await pc.findOneAndUpdate(
          filter,
          { $inc: { stock: delta }, $set: { updatedAt: new Date().toISOString() } },
          { returnDocument: 'after' },
        );
        return d ? fromDoc<Product>(d) : null;
      },
    },
    reservations: {
      async findByOrderId(orderId) { const d = await rc.findOne({ orderId }); return d ? fromDoc<Reservation>(d) : null; },
      async insert(r) { await rc.insertOne(toDoc(r)); },
      async markReleased(orderId) { await rc.updateOne({ orderId }, { $set: { status: 'RELEASED' } }); },
    },
    close: () => client.close(),
  };
}
