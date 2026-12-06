import express, { type NextFunction, type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSchema, createYoga } from 'graphql-yoga';
import { InventoryApi, OrdersApi, RestClient } from './clients.js';
import { resolvers, type Ctx } from './resolvers.js';
import { typeDefs } from './schema.js';

export interface GatewayConfig {
  inventoryUrl: string;
  ordersUrl: string;
  /** Максимум запросов с одного IP за окно (0 — без ограничения). */
  rateLimit?: number;
  rateWindowMs?: number;
}

/** Ограничение частоты запросов (fixed window) — сквозная функция шлюза. */
function rateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const rec = hits.get(key);
    if (!rec || rec.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (++rec.count > limit) {
      res.setHeader('Retry-After', Math.ceil((rec.resetAt - now) / 1000));
      return res.status(429).json({ errors: [{ message: 'Слишком много запросов', extensions: { code: 'RATE_LIMITED' } }] });
    }
    next();
  };
}

export function createApp(cfg: GatewayConfig) {
  const ctx: Ctx = {
    inventory: new InventoryApi(new RestClient(cfg.inventoryUrl, 'склад')),
    orders: new OrdersApi(new RestClient(cfg.ordersUrl, 'заказы')),
  };
  const yoga = createYoga<object, Ctx>({
    schema: createSchema({ typeDefs, resolvers: resolvers as any }),
    context: () => ctx,
    graphqlEndpoint: '/graphql',
    maskedErrors: false,
    landingPage: false,
  });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // сквозное логирование с идентификатором запроса
  app.use((req, res, next) => {
    const id = (req.headers['x-request-id'] as string) ?? randomUUID();
    res.setHeader('x-request-id', id);
    const t0 = Date.now();
    res.on('finish', () => console.log(`[gw] ${id} ${req.method} ${req.originalUrl} -> ${res.statusCode} ${Date.now() - t0}ms`));
    next();
  });
  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'api-gateway' }));
  if (cfg.rateLimit) app.use('/graphql', rateLimiter(cfg.rateLimit, cfg.rateWindowMs ?? 60_000));
  app.use(yoga.graphqlEndpoint, yoga);
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
  return app;
}
