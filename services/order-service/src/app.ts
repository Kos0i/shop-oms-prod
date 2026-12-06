import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express';
import { z, ZodError } from 'zod';
import { AppError } from './errors.js';
import type { OrderStatus } from './domain.js';
import type { OrderService } from './service.js';

const STATUSES = ['PENDING', 'CONFIRMED', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REJECTED'] as const;

const newOrder = z.object({
  customer: z.object({ name: z.string().trim().min(1).max(200), email: z.string().trim().email() }),
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive().max(1000) })).min(1).max(100),
});
const statusBody = z.object({ status: z.enum(STATUSES) });

type Handler = (req: Request, res: Response) => Promise<unknown>;
const h = (fn: Handler): RequestHandler => (req, res, next) => { fn(req, res).catch(next); };

export function createApp(service: OrderService) {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'order-service' }));

  app.get('/orders', h(async (req, res) => {
    const s = typeof req.query.status === 'string' ? z.enum(STATUSES).parse(req.query.status) : undefined;
    res.json(await service.listOrders(s as OrderStatus | undefined));
  }));
  app.post('/orders', h(async (req, res) => {
    res.status(201).json(await service.createOrder(newOrder.parse(req.body)));
  }));
  app.get('/orders/:id', h(async (req, res) => { res.json(await service.getOrder(req.params.id)); }));
  app.post('/orders/:id/status', h(async (req, res) => {
    res.json(await service.changeStatus(req.params.id, statusBody.parse(req.body).status));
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
