/**
 * Сквозной тест: поднимает три сервиса в одном процессе (хранилища в памяти)
 * и проходит сценарий через публичный GraphQL-API шлюза.
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp as inventoryApp } from '../services/inventory-service/src/app.js';
import { createMemoryRepositories } from '../services/inventory-service/src/repository.js';
import { InventoryService } from '../services/inventory-service/src/service.js';
import { createApp as ordersApp } from '../services/order-service/src/app.js';
import { HttpInventoryClient } from '../services/order-service/src/inventory-client.js';
import { createMemoryStore } from '../services/order-service/src/repository.js';
import { OrderService } from '../services/order-service/src/service.js';
import { createApp as gatewayApp } from '../services/api-gateway/src/app.js';

const servers: import('node:http').Server[] = [];
let gw = '';
const listen = (app: import('express').Express) =>
  new Promise<string>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => { servers.push(s); resolve(`http://127.0.0.1:${(s.address() as AddressInfo).port}`); });
  });

async function gql<T = any>(query: string, variables?: object): Promise<{ data?: T; errors?: { message: string }[] }> {
  const r = await fetch(gw + '/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return r.json() as any;
}

before(async () => {
  const inv = await listen(inventoryApp(new InventoryService(createMemoryRepositories())));
  const ord = await listen(ordersApp(new OrderService(createMemoryStore(), new HttpInventoryClient(inv))));
  gw = await listen(gatewayApp({ inventoryUrl: inv, ordersUrl: ord, rateLimit: 1000 }));
});
after(() => { servers.forEach((s) => s.close()); });

test('полный сценарий: товар → заказ → оплата → отмена другого заказа → возврат остатка', async () => {
  const created = await gql(`mutation { createProduct(input:{sku:"MUG-1", name:"Кружка", price:350, stock:5, reorderLevel:2}){ id stock lowStock } }`);
  const id = created.data.createProduct.id;
  assert.equal(created.data.createProduct.lowStock, false);

  const o1 = await gql(`mutation($p:ID!){ createOrder(customer:{name:"Анна", email:"a@ex.com"}, items:[{productId:$p, quantity:3}]){ id status total items{ name quantity product{ stock lowStock } } } }`, { p: id });
  assert.equal(o1.data.createOrder.status, 'CONFIRMED');
  assert.equal(o1.data.createOrder.total, 1050);
  assert.equal(o1.data.createOrder.items[0].product.stock, 2);
  assert.equal(o1.data.createOrder.items[0].product.lowStock, true);

  const rejected = await gql(`mutation($p:ID!){ createOrder(customer:{name:"Борис", email:"b@ex.com"}, items:[{productId:$p, quantity:4}]){ status rejectionReason } }`, { p: id });
  assert.equal(rejected.data.createOrder.status, 'REJECTED');
  assert.match(rejected.data.createOrder.rejectionReason, /Недостаточно/);

  const paid = await gql(`mutation($i:ID!){ updateOrderStatus(id:$i, status:PAID){ status } }`, { i: o1.data.createOrder.id });
  assert.equal(paid.data.updateOrderStatus.status, 'PAID');

  const cancelled = await gql(`mutation($i:ID!){ updateOrderStatus(id:$i, status:CANCELLED){ status } }`, { i: o1.data.createOrder.id });
  assert.equal(cancelled.data.updateOrderStatus.status, 'CANCELLED');

  const after = await gql(`query($p:ID!){ product(id:$p){ stock } }`, { p: id });
  assert.equal(after.data.product.stock, 5);
});

test('ошибки сервисов доходят до клиента GraphQL с понятным текстом', async () => {
  const r = await gql(`mutation { createOrder(customer:{name:"X", email:"not-an-email"}, items:[{productId:"1", quantity:1}]){ id } }`);
  assert.ok(r.errors?.length);
  const bad = await gql(`mutation { updateOrderStatus(id:"missing", status:PAID){ id } }`);
  assert.match(bad.errors![0].message, /не найден/);
});

test('/health отвечает, rate limit не мешает обычной работе', async () => {
  const r = await fetch(gw + '/health');
  assert.equal((await r.json() as any).status, 'ok');
});
