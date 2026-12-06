import { randomUUID } from 'node:crypto';
import { AppError, conflict, notFound } from './errors.js';
import {
  assertTransition, holdsStock, MANUAL_TARGETS,
  type Customer, type Order, type OrderItem, type OrderStatus,
} from './domain.js';
import {
  InventoryUnavailableError, StockRejectedError, type InventoryClient,
} from './inventory-client.js';
import type { OrderStore } from './repository.js';

export interface NewOrder {
  customer: Customer;
  items: { productId: string; quantity: number }[];
}

/**
 * Оркестрация создания заказа (упрощённая сага):
 *   1) создать заказ в статусе PENDING;
 *   2) запросить резерв на складе;
 *   3) успех → CONFIRMED, отказ/недоступность склада → REJECTED (компенсация не нужна: резерв не создан).
 * Отмена оплаченного/подтверждённого заказа — компенсирующее действие release.
 */
export class OrderService {
  constructor(private readonly store: OrderStore, private readonly inventory: InventoryClient) {}

  async createOrder(input: NewOrder): Promise<Order> {
    const merged = new Map<string, number>();
    for (const it of input.items) merged.set(it.productId, (merged.get(it.productId) ?? 0) + it.quantity);

    const items: OrderItem[] = [];
    for (const [productId, quantity] of merged) {
      let p;
      try {
        p = await this.inventory.getProduct(productId);
      } catch (e) {
        if (e instanceof InventoryUnavailableError) throw new AppError(503, 'INVENTORY_UNAVAILABLE', e.message);
        throw e;
      }
      if (!p) throw new AppError(422, 'UNKNOWN_PRODUCT', `Товар ${productId} не найден в каталоге`);
      items.push({
        productId, sku: p.sku, name: p.name, unitPrice: p.price, quantity,
        lineTotal: Math.round(p.price * quantity * 100) / 100,
      });
    }

    const ts = new Date().toISOString();
    const order: Order = {
      id: randomUUID(),
      customer: input.customer,
      items,
      total: Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100,
      status: 'PENDING',
      createdAt: ts,
      updatedAt: ts,
    };
    await this.store.orders.insert(order);

    try {
      await this.inventory.reserve(order.id, [...merged].map(([productId, quantity]) => ({ productId, quantity })));
      order.status = 'CONFIRMED';
    } catch (e) {
      if (e instanceof StockRejectedError || e instanceof InventoryUnavailableError) {
        order.status = 'REJECTED';
        order.rejectionReason = e.message;
      } else {
        throw e;
      }
    }
    order.updatedAt = new Date().toISOString();
    await this.store.orders.replace(order);
    return order;
  }

  listOrders(status?: OrderStatus) {
    return this.store.orders.list({ status });
  }

  async getOrder(id: string): Promise<Order> {
    const o = await this.store.orders.findById(id);
    if (!o) throw notFound('Заказ');
    return o;
  }

  async changeStatus(id: string, target: OrderStatus): Promise<Order> {
    if (!MANUAL_TARGETS.includes(target)) {
      throw conflict(`Статус ${target} нельзя установить вручную`, 'INVALID_TRANSITION');
    }
    const order = await this.getOrder(id);
    assertTransition(order.status, target);

    if (target === 'CANCELLED' && holdsStock(order.status)) {
      try {
        await this.inventory.release(order.id);
      } catch (e) {
        if (e instanceof InventoryUnavailableError) {
          throw new AppError(502, 'RELEASE_FAILED', 'Не удалось вернуть товар на склад, статус не изменён');
        }
        throw e;
      }
    }
    order.status = target;
    order.updatedAt = new Date().toISOString();
    await this.store.orders.replace(order);
    return order;
  }
}
