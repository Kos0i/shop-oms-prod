// Наполнение демонстрационными данными: node scripts/seed.mjs [http://localhost:4000/graphql]
const url = process.argv[2] ?? 'http://localhost:4000/graphql';
const items = [
  { sku: 'MUG-001', name: 'Кружка керамическая', price: 350, stock: 40, reorderLevel: 10 },
  { sku: 'TSH-002', name: 'Футболка хлопковая', price: 990, stock: 25, reorderLevel: 8 },
  { sku: 'NTB-003', name: 'Блокнот A5', price: 190, stock: 5, reorderLevel: 10 },
  { sku: 'BAG-004', name: 'Сумка-шоппер', price: 640, stock: 12, reorderLevel: 4 },
];
for (const input of items) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'mutation($i: ProductInput!){ createProduct(input:$i){ sku stock } }', variables: { i: input } }) });
  const j = await r.json();
  console.log(j.errors ? `✗ ${input.sku}: ${j.errors[0].message}` : `✓ ${input.sku}`);
}
