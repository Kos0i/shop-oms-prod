// Замер задержек через GraphQL-шлюз.
// Использование: node scripts/bench.mjs [url] [requests] [concurrency] [read|write]
const url = process.argv[2] ?? 'http://localhost:4000/graphql';
const N = +(process.argv[3] ?? 1000), C = +(process.argv[4] ?? 20), mode = process.argv[5] ?? 'read';
const gql = async (query, variables) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
  return r.json();
};
let body;
if (mode === 'write') {
  const sku = 'BENCH-' + Date.now();
  const p = await gql('mutation($i: ProductInput!){ createProduct(input:$i){ id } }', { i: { sku, name: 'Bench', price: 1, stock: N + 10 } });
  body = { query: 'mutation($p: ID!){ createOrder(customer:{name:"Bench",email:"b@ex.com"}, items:[{productId:$p, quantity:1}]){ status } }', variables: { p: p.data.createProduct.id } };
} else {
  body = { query: '{ products { sku name price stock lowStock } }' };
}
const payload = JSON.stringify(body);
const lat = []; let idx = 0, errors = 0;
async function worker() {
  while (idx++ < N) {
    const t = performance.now();
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload });
      const j = await r.json();
      if (!r.ok || j.errors) errors++;
    } catch { errors++; }
    lat.push(performance.now() - t);
  }
}
const t0 = performance.now();
await Promise.all(Array.from({ length: C }, worker));
const sec = (performance.now() - t0) / 1000;
lat.sort((a, b) => a - b);
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(lat.length * q))].toFixed(1);
console.log(`mode=${mode} requests=${N} concurrency=${C} errors=${errors} rps=${(N / sec).toFixed(0)} p50=${p(.5)}ms p95=${p(.95)}ms p99=${p(.99)}ms`);
