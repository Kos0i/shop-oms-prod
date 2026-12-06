import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from './errors.js';
import {
  InventoryUnavailableError, StockRejectedError, type InventoryClient, type ProductDto,
} from './inventory-client.js';
import { createMemoryStore } from './repository.js';
import { OrderService } from './service.js';

class FakeInventory implements InventoryClient {
  products = new Map<string, ProductDto>([['p1', { id: 'p1', sku: 'S1', name: 'Кружка', price: 300, stock: 5 }]]);
  reserved: string[] = [];
  released: string[] = [];
  down = false;
  async getProduct(id: string) { if (this.down) throw new InventoryUnavailableError('down'); return this.products.get(id) ?? null; }
  async reserve(orderId: string, items: { productId: string; quantity: number }[]) {
    if (this.down) throw new InventoryUnavailableError('Сервис склада недоступен');
    for (const i of items) if ((this.products.get(i.productId)?.stock ?? 0) < i.quantity) throw new StockRejectedError('Недостаточно товара');
    this.reserved.push(orderId);
  }
  async release(orderId: string) { if (this.down) throw new InventoryUnavailableError('down'); this.released.push(orderId); }
}

const customer = { name: 'Иван', email: 'ivan@example.com' };
const make = () => { const inv = new FakeInventory(); return { inv, svc: new OrderService(createMemoryStore(), inv) }; };

test('успешный заказ: цены фиксируются, статус CONFIRMED, итог посчитан', async () => {
  const { svc, inv } = make();
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 2 }, { productId: 'p1', quantity: 1 }] });
  assert.equal(o.status, 'CONFIRMED');
  assert.equal(o.items.length, 1);
  assert.equal(o.items[0].quantity, 3);
  assert.equal(o.total, 900);
  assert.equal(inv.reserved.length, 1);
});

test('нехватка товара → REJECTED с причиной, заказ сохраняется', async () => {
  const { svc } = make();
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 99 }] });
  assert.equal(o.status, 'REJECTED');
  assert.match(o.rejectionReason ?? '', /Недостаточно/);
  assert.equal((await svc.getOrder(o.id)).status, 'REJECTED');
});

test('неизвестный товар → 422', async () => {
  const { svc } = make();
  await assert.rejects(() => svc.createOrder({ customer, items: [{ productId: 'nope', quantity: 1 }] }), (e: AppError) => e.status === 422);
});

test('склад недоступен при резервировании → REJECTED', async () => {
  const { svc, inv } = make();
  // getProduct проходит, а reserve падает
  const orig = inv.reserve.bind(inv);
  inv.reserve = async () => { throw new InventoryUnavailableError('Сервис склада недоступен'); };
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  inv.reserve = orig;
  assert.equal(o.status, 'REJECTED');
});

test('жизненный цикл: CONFIRMED → PAID → SHIPPED → DELIVERED', async () => {
  const { svc } = make();
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  for (const s of ['PAID', 'SHIPPED', 'DELIVERED'] as const) assert.equal((await svc.changeStatus(o.id, s)).status, s);
});

test('недопустимый переход отклоняется', async () => {
  const { svc } = make();
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  await assert.rejects(() => svc.changeStatus(o.id, 'DELIVERED'), (e: AppError) => e.code === 'INVALID_TRANSITION');
});

test('отмена подтверждённого заказа снимает резерв; при недоступном складе статус не меняется', async () => {
  const { svc, inv } = make();
  const o1 = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  await svc.changeStatus(o1.id, 'CANCELLED');
  assert.deepEqual(inv.released, [o1.id]);

  const o2 = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  inv.down = true;
  await assert.rejects(() => svc.changeStatus(o2.id, 'CANCELLED'), (e: AppError) => e.code === 'RELEASE_FAILED');
  inv.down = false;
  assert.equal((await svc.getOrder(o2.id)).status, 'CONFIRMED');
});

test('отменённый заказ нельзя оплатить', async () => {
  const { svc } = make();
  const o = await svc.createOrder({ customer, items: [{ productId: 'p1', quantity: 1 }] });
  await svc.changeStatus(o.id, 'CANCELLED');
  await assert.rejects(() => svc.changeStatus(o.id, 'PAID'), (e: AppError) => e.code === 'INVALID_TRANSITION');
});
