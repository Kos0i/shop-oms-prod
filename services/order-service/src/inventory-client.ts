/** Контракт с сервисом склада. Интерфейс позволяет подменять реализацию в тестах (Dependency Inversion). */
export interface ProductDto {
  id: string;
  sku: string;
  name: string;
  price: number;
  stock: number;
}

export class InventoryUnavailableError extends Error {}
export class StockRejectedError extends Error {}

export interface InventoryClient {
  getProduct(id: string): Promise<ProductDto | null>;
  reserve(orderId: string, items: { productId: string; quantity: number }[]): Promise<void>;
  release(orderId: string): Promise<void>;
}

export class HttpInventoryClient implements InventoryClient {
  constructor(private readonly baseUrl: string, private readonly timeoutMs = 3000) {}

  private async call(path: string, init?: RequestInit): Promise<Response> {
    try {
      return await fetch(this.baseUrl + path, {
        ...init,
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new InventoryUnavailableError('Сервис склада недоступен');
    }
  }

  async getProduct(id: string): Promise<ProductDto | null> {
    const r = await this.call(`/products/${encodeURIComponent(id)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new InventoryUnavailableError(`Сервис склада вернул ${r.status}`);
    return (await r.json()) as ProductDto;
  }

  async reserve(orderId: string, items: { productId: string; quantity: number }[]): Promise<void> {
    const r = await this.call('/stock/reserve', { method: 'POST', body: JSON.stringify({ orderId, items }) });
    if (r.ok) return;
    const body = (await r.json().catch(() => ({}))) as { message?: string };
    if (r.status === 409 || r.status === 404) throw new StockRejectedError(body.message ?? 'Склад отклонил резервирование');
    throw new InventoryUnavailableError(`Сервис склада вернул ${r.status}`);
  }

  async release(orderId: string): Promise<void> {
    const r = await this.call('/stock/release', { method: 'POST', body: JSON.stringify({ orderId }) });
    if (!r.ok) throw new InventoryUnavailableError(`Не удалось снять резерв (${r.status})`);
  }
}
