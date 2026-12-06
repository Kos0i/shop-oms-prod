export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  price: number;
  stock: number;
  reorderLevel: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReservationItem {
  productId: string;
  quantity: number;
}

export interface Reservation {
  id: string;
  orderId: string;
  items: ReservationItem[];
  status: 'ACTIVE' | 'RELEASED';
  createdAt: string;
}

export type ProductPatch = Partial<Pick<Product, 'name' | 'description' | 'price' | 'reorderLevel'>>;
