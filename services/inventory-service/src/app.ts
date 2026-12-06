import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express';
import { z, ZodError } from 'zod';
import { AppError } from './errors.js';
import type { InventoryService } from './service.js';

const money = z.number().nonnegative().finite();
const qty = z.number().int().positive();

const newProduct = z.object({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  price: money,
  stock: z.number().int().nonnegative().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
});
const patchProduct = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  price: money.optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
});
const adjust = z.object({ delta: z.number().int().refine((n) => n !== 0, 'delta не может быть 0') });
const reserve = z.object({
  orderId: z.string().min(1),
  items: z.array(z.object({ productId: z.string().min(1), quantity: qty })).min(1),
});
const release = z.object({ orderId: z.string().min(1) });

type Handler = (req: Request, res: Response) => Promise<unknown>;
/** Express 4 не перехватывает отклонённые промисы — пробрасываем ошибки в error middleware. */
const h = (fn: Handler): RequestHandler => (req, res, next) => { fn(req, res).catch(next); };

/** Слой контроллеров: разбор HTTP-запроса, валидация, вызов сервиса, формирование ответа (View = JSON DTO). */
export function createApp(service: InventoryService) {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'inventory-service' }));

  app.get('/products', h(async (req, res) => {
    res.json(
      await service.listProducts({
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        lowStockOnly: req.query.lowStock === 'true',
      }),
    );
  }));
  app.post('/products', h(async (req, res) => {
    res.status(201).json(await service.createProduct(newProduct.parse(req.body)));
  }));
  app.get('/products/:id', h(async (req, res) => { res.json(await service.getProduct(req.params.id)); }));
  app.patch('/products/:id', h(async (req, res) => {
    res.json(await service.updateProduct(req.params.id, patchProduct.parse(req.body)));
  }));
  app.post('/products/:id/adjust', h(async (req, res) => {
    res.json(await service.adjustStock(req.params.id, adjust.parse(req.body).delta));
  }));

  app.post('/stock/reserve', h(async (req, res) => {
    const { orderId, items } = reserve.parse(req.body);
    res.status(201).json(await service.reserve(orderId, items));
  }));
  app.post('/stock/release', h(async (req, res) => {
    res.json(await service.release(release.parse(req.body).orderId));
  }));

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof ZodError) {
      res.status(400).json({ code: 'VALIDATION', message: 'Некорректные данные', details: err.issues });
    } else if (err instanceof AppError) {
      res.status(err.status).json({ code: err.code, message: err.message });
    } else if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ code: 'BAD_JSON', message: 'Некорректный JSON' });
    } else {
      console.error(err);
      res.status(500).json({ code: 'INTERNAL', message: 'Внутренняя ошибка сервера' });
    }
  };
  app.use(onError);
  return app;
}
