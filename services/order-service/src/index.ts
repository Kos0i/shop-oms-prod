import { createApp } from './app.js';
import { HttpInventoryClient } from './inventory-client.js';
import { createMemoryStore, createMongoStore } from './repository.js';
import { OrderService } from './service.js';

const port = Number(process.env.PORT ?? 3002);
const mongoUrl = process.env.MONGO_URL;
const inventoryUrl = process.env.INVENTORY_URL ?? 'http://localhost:3001';

if (!mongoUrl) console.warn('[orders] MONGO_URL не задан — используется хранилище в памяти');
const store = mongoUrl ? await createMongoStore(mongoUrl, process.env.MONGO_DB ?? 'orders') : createMemoryStore();

const server = createApp(new OrderService(store, new HttpInventoryClient(inventoryUrl))).listen(port, () =>
  console.log(`[orders] listening on :${port} (${mongoUrl ? 'MongoDB' : 'in-memory'}), inventory=${inventoryUrl}`),
);

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => server.close(() => store.close().then(() => process.exit(0))));
}
