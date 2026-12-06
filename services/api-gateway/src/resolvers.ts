import type { InventoryApi, OrdersApi, Product } from './clients.js';

export interface Ctx { inventory: InventoryApi; orders: OrdersApi }

/** Резолверы = слой «Controller» шлюза: агрегируют данные нескольких сервисов в единый граф. */
export const resolvers = {
  Query: {
    products: (_: unknown, a: { search?: string; lowStockOnly?: boolean }, c: Ctx) => c.inventory.products(a),
    product: (_: unknown, a: { id: string }, c: Ctx) => c.inventory.product(a.id),
    orders: (_: unknown, a: { status?: string }, c: Ctx) => c.orders.list(a.status),
    order: (_: unknown, a: { id: string }, c: Ctx) => c.orders.get(a.id),
  },
  Mutation: {
    createProduct: (_: unknown, a: { input: unknown }, c: Ctx) => c.inventory.create(a.input),
    updateProduct: (_: unknown, a: { id: string; input: unknown }, c: Ctx) => c.inventory.update(a.id, a.input),
    adjustStock: (_: unknown, a: { productId: string; delta: number }, c: Ctx) => c.inventory.adjust(a.productId, a.delta),
    createOrder: (_: unknown, a: { customer: unknown; items: unknown }, c: Ctx) =>
      c.orders.create({ customer: a.customer, items: a.items }),
    updateOrderStatus: (_: unknown, a: { id: string; status: string }, c: Ctx) => c.orders.setStatus(a.id, a.status),
  },
  Product: {
    lowStock: (p: Product) => p.stock <= p.reorderLevel,
  },
  OrderItem: {
    product: (i: { productId: string }, _: unknown, c: Ctx) => c.inventory.product(i.productId),
  },
};
