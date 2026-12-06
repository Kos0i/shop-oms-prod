import { createApp } from './app.js';
import { createMemoryRepositories, createMongoRepositories } from './repository.js';
import { InventoryService } from './service.js';

const port = Number(process.env.PORT ?? 3001);
const mongoUrl = process.env.MONGO_URL;

if (!mongoUrl) console.warn('[inventory] MONGO_URL не задан — используется хранилище в памяти');
const repo = mongoUrl
  ? await createMongoRepositories(mongoUrl, process.env.MONGO_DB ?? 'inventory')
  : createMemoryRepositories();

const server = createApp(new InventoryService(repo)).listen(port, () =>
  console.log(`[inventory] listening on :${port} (${mongoUrl ? 'MongoDB' : 'in-memory'})`),
);

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => server.close(() => repo.close().then(() => process.exit(0))));
}
