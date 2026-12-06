import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 4000);
createApp({
  inventoryUrl: process.env.INVENTORY_URL ?? 'http://localhost:3001',
  ordersUrl: process.env.ORDERS_URL ?? 'http://localhost:3002',
  rateLimit: Number(process.env.RATE_LIMIT ?? 300),
}).listen(port, () => console.log(`[gw] listening on :${port}`));
