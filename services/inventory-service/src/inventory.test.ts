import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from './errors.js';
import { createMemoryRepositories } from './repository.js';
import { InventoryService } from './service.js';

const make = () => new InventoryService(createMemoryRepositories());

test('создание товара и запрет дубликата артикула', async () => {
  const s = make();
  await s.createProduct({ sku: 'A-1', name: 'Кружка', price: 300, stock: 5 });
  await assert.rejects(() => s.createProduct({ sku: 'A-1', name: 'Другая', price: 1 }), (e: AppError) => e.code === 'SKU_EXISTS');
});

test('резервирование уменьшает остаток, release возвращает', async () => {
  const s = make();
  const p = await s.createProduct({ sku: 'A-1', name: 'Кружка', price: 300, stock: 5 });
  await s.reserve('o1', [{ productId: p.id, quantity: 3 }]);
  assert.equal((await s.getProduct(p.id)).stock, 2);
  await s.release('o1');
  assert.equal((await s.getProduct(p.id)).stock, 5);
  await s.release('o1'); // идемпотентно
  assert.equal((await s.getProduct(p.id)).stock, 5);
});

test('резервирование идемпотентно по orderId', async () => {
  const s = make();
  const p = await s.createProduct({ sku: 'A-1', name: 'Кружка', price: 300, stock: 5 });
  await s.reserve('o1', [{ productId: p.id, quantity: 3 }]);
  await s.reserve('o1', [{ productId: p.id, quantity: 3 }]);
  assert.equal((await s.getProduct(p.id)).stock, 2);
});

test('«всё или ничего»: при нехватке одной позиции остальные откатываются', async () => {
  const s = make();
  const a = await s.createProduct({ sku: 'A', name: 'A', price: 1, stock: 10 });
  const b = await s.createProduct({ sku: 'B', name: 'B', price: 1, stock: 1 });
  await assert.rejects(
    () => s.reserve('o1', [{ productId: a.id, quantity: 4 }, { productId: b.id, quantity: 2 }]),
    (e: AppError) => e.code === 'INSUFFICIENT_STOCK',
  );
  assert.equal((await s.getProduct(a.id)).stock, 10);
  assert.equal((await s.getProduct(b.id)).stock, 1);
});

test('параллельные резервы не уводят остаток в минус', async () => {
  const s = make();
  const p = await s.createProduct({ sku: 'A', name: 'A', price: 1, stock: 5 });
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) => s.reserve(`o${i}`, [{ productId: p.id, quantity: 1 }])),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 5);
  assert.equal((await s.getProduct(p.id)).stock, 0);
});

test('низкий остаток находится фильтром lowStockOnly', async () => {
  const s = make();
  await s.createProduct({ sku: 'A', name: 'A', price: 1, stock: 2, reorderLevel: 5 });
  await s.createProduct({ sku: 'B', name: 'B', price: 1, stock: 50, reorderLevel: 5 });
  assert.deepEqual((await s.listProducts({ lowStockOnly: true })).map((p) => p.sku), ['A']);
});

test('корректировка не может сделать остаток отрицательным', async () => {
  const s = make();
  const p = await s.createProduct({ sku: 'A', name: 'A', price: 1, stock: 2 });
  await assert.rejects(() => s.adjustStock(p.id, -3), (e: AppError) => e.code === 'NEGATIVE_STOCK');
  assert.equal((await s.adjustStock(p.id, 10)).stock, 12);
});
