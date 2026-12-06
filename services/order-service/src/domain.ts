import { conflict } from './errors.js';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'REJECTED';

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Customer {
  name: string;
  email: string;
}

export interface Order {
  id: string;
  customer: Customer;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Паттерн State (в табличной форме): допустимые переходы жизненного цикла заказа.
 * PENDING и REJECTED устанавливаются только внутри сервиса при создании заказа.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ['CONFIRMED', 'REJECTED'],
  CONFIRMED: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
  REJECTED: [],
};

export const MANUAL_TARGETS: readonly OrderStatus[] = ['PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!TRANSITIONS[from].includes(to)) {
    throw conflict(`Недопустимый переход статуса заказа: ${from} → ${to}`, 'INVALID_TRANSITION');
  }
}

/** Заказ, у которого товар уже зарезервирован на складе (и при отмене его нужно вернуть). */
export const holdsStock = (s: OrderStatus) => s === 'CONFIRMED' || s === 'PAID';
