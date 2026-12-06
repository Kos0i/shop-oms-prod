import { randomUUID } from 'node:crypto';
import { conflict, notFound } from './errors.js';
import type { Product, ProductPatch, Reservation, ReservationItem } from './domain.js';
import type { Repositories } from './repository.js';

export interface NewProduct {
  sku: string;
  name: string;
  description?: string;
  price: number;
  stock?: number;
  reorderLevel?: number;
}

/** Слой бизнес-логики (Model в терминах MVC). */
export class InventoryService {
  constructor(private readonly repo: Repositories) {}

  async createProduct(input: NewProduct): Promise<Product> {
    if (await this.repo.products.findBySku(input.sku)) {
      throw conflict(`Товар с артикулом ${input.sku} уже существует`, 'SKU_EXISTS');
    }
    const ts = new Date().toISOString();
    const product: Product = {
      id: randomUUID(),
      sku: input.sku,
      name: input.name,
      description: input.description ?? '',
      price: input.price,
      stock: input.stock ?? 0,
      reorderLevel: input.reorderLevel ?? 0,
      createdAt: ts,
      updatedAt: ts,
    };
    await this.repo.products.insert(product);
    return product;
  }

  listProducts(filter: { search?: string; lowStockOnly?: boolean }) {
    return this.repo.products.list(filter);
  }

  async getProduct(id: string): Promise<Product> {
    const p = await this.repo.products.findById(id);
    if (!p) throw notFound('Товар');
    return p;
  }

  async updateProduct(id: string, patch: ProductPatch): Promise<Product> {
    const p = await this.repo.products.update(id, patch);
    if (!p) throw notFound('Товар');
    return p;
  }

  /** Пополнение (delta > 0) или списание/инвентаризационная корректировка (delta < 0). */
  async adjustStock(id: string, delta: number): Promise<Product> {
    const p = await this.repo.products.adjustStock(id, delta);
    if (p) return p;
    const existing = await this.repo.products.findById(id);
    if (!existing) throw notFound('Товар');
    throw conflict(`Остаток не может стать отрицательным (сейчас ${existing.stock})`, 'NEGATIVE_STOCK');
  }

  /**
   * Резервирование товаров под заказ по принципу «всё или ничего».
   * Операция идемпотентна: повторный вызов с тем же orderId возвращает прежний результат.
   */
  async reserve(orderId: string, items: ReservationItem[]): Promise<Reservation> {
    const existing = await this.repo.reservations.findByOrderId(orderId);
    if (existing?.status === 'ACTIVE') return existing;
    if (existing) throw conflict('Резерв по этому заказу уже был снят', 'ALREADY_RELEASED');

    const merged = new Map<string, number>();
    for (const it of items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.quantity);

    const done: ReservationItem[] = [];
    try {
      for (const [productId, quantity] of merged) {
        const updated = await this.repo.products.adjustStock(productId, -quantity);
        if (!updated) {
          const p = await this.repo.products.findById(productId);
          if (!p) throw notFound(`Товар ${productId}`);
          throw conflict(
            `Недостаточно товара «${p.name}»: доступно ${p.stock}, запрошено ${quantity}`,
            'INSUFFICIENT_STOCK',
          );
        }
        done.push({ productId, quantity });
      }
    } catch (e) {
      // компенсация: возвращаем уже списанные позиции
      for (const d of done) await this.repo.products.adjustStock(d.productId, d.quantity);
      throw e;
    }

    const reservation: Reservation = {
      id: randomUUID(),
      orderId,
      items: [...merged].map(([productId, quantity]) => ({ productId, quantity })),
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    await this.repo.reservations.insert(reservation);
    return reservation;
  }

  async release(orderId: string): Promise<Reservation> {
    const r = await this.repo.reservations.findByOrderId(orderId);
    if (!r) throw notFound('Резерв');
    if (r.status === 'RELEASED') return r;
    for (const it of r.items) await this.repo.products.adjustStock(it.productId, it.quantity);
    await this.repo.reservations.markReleased(orderId);
    return { ...r, status: 'RELEASED' };
  }
}
