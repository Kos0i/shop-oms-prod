import { MongoClient } from 'mongodb';
import type { Order, OrderStatus } from './domain.js';

export interface OrderRepository {
  insert(o: Order): Promise<void>;
  findById(id: string): Promise<Order | null>;
  list(filter: { status?: OrderStatus }): Promise<Order[]>;
  replace(o: Order): Promise<void>;
}

export interface OrderStore {
  orders: OrderRepository;
  close(): Promise<void>;
}

export function createMemoryStore(): OrderStore {
  const m = new Map<string, Order>();
  const clone = (o: Order): Order => structuredClone(o);
  return {
    orders: {
      async insert(o) { m.set(o.id, clone(o)); },
      async findById(id) { const o = m.get(id); return o ? clone(o) : null; },
      async list({ status }) {
        return [...m.values()]
          .filter((o) => !status || o.status === status)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(clone);
      },
      async replace(o) { m.set(o.id, clone(o)); },
    },
    async close() {},
  };
}

const toDoc = ({ id, ...rest }: Order) => ({ _id: id, ...rest });
const fromDoc = (d: any): Order => { const { _id, ...rest } = d; return { id: _id, ...rest } as Order; };

export async function createMongoStore(url: string, dbName = 'orders'): Promise<OrderStore> {
  const client = new MongoClient(url);
  await client.connect();
  const col = client.db(dbName).collection<any>('orders');
  await col.createIndex({ status: 1, createdAt: -1 });
  return {
    orders: {
      async insert(o) { await col.insertOne(toDoc(o)); },
      async findById(id) { const d = await col.findOne({ _id: id }); return d ? fromDoc(d) : null; },
      async list({ status }) {
        return (await col.find(status ? { status } : {}).sort({ createdAt: -1 }).toArray()).map(fromDoc);
      },
      async replace(o) { await col.replaceOne({ _id: o.id }, toDoc(o)); },
    },
    close: () => client.close(),
  };
}
