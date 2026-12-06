import { GraphQLError } from 'graphql';

/** Тонкий REST-клиент к внутреннему сервису; переводит HTTP-ошибки в GraphQL-ошибки с кодом. */
export class RestClient {
  constructor(private readonly baseUrl: string, private readonly name: string) {}

  async request<T>(path: string, init?: { method?: string; body?: unknown }, opts: { nullOn404?: boolean } = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        method: init?.method ?? 'GET',
        headers: { 'content-type': 'application/json' },
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new GraphQLError(`Сервис «${this.name}» недоступен`, { extensions: { code: 'SERVICE_UNAVAILABLE' } });
    }
    if (res.status === 404 && opts.nullOn404) return null as T;
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      throw new GraphQLError(data?.message ?? `Ошибка сервиса «${this.name}» (${res.status})`, {
        extensions: { code: data?.code ?? 'UPSTREAM_ERROR', upstreamStatus: res.status },
      });
    }
    return data as T;
  }
}

const q = (params: Record<string, string | boolean | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== false) sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
};

export interface Product { id: string; sku: string; name: string; description: string; price: number; stock: number; reorderLevel: number; createdAt: string; updatedAt: string }
export interface Order { id: string; [k: string]: unknown }

export class InventoryApi {
  constructor(private readonly c: RestClient) {}
  products = (a: { search?: string; lowStockOnly?: boolean }) =>
    this.c.request<Product[]>(`/products${q({ search: a.search, lowStock: a.lowStockOnly })}`);
  product = (id: string) => this.c.request<Product | null>(`/products/${encodeURIComponent(id)}`, undefined, { nullOn404: true });
  create = (body: unknown) => this.c.request<Product>('/products', { method: 'POST', body });
  update = (id: string, body: unknown) => this.c.request<Product>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body });
  adjust = (id: string, delta: number) =>
    this.c.request<Product>(`/products/${encodeURIComponent(id)}/adjust`, { method: 'POST', body: { delta } });
}

export class OrdersApi {
  constructor(private readonly c: RestClient) {}
  list = (status?: string) => this.c.request<Order[]>(`/orders${q({ status })}`);
  get = (id: string) => this.c.request<Order | null>(`/orders/${encodeURIComponent(id)}`, undefined, { nullOn404: true });
  create = (body: unknown) => this.c.request<Order>('/orders', { method: 'POST', body });
  setStatus = (id: string, status: string) =>
    this.c.request<Order>(`/orders/${encodeURIComponent(id)}/status`, { method: 'POST', body: { status } });
}
