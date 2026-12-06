# shop-oms — система управления инвентарем и заказами (MVP)

Учебный прототип для курсовой работы: микросервисная архитектура с API Gateway.

```
Клиент ──GraphQL──▶ api-gateway :4000 ──REST──▶ inventory-service :3001 ──▶ MongoDB (inventory)
                         │                                  ▲
                         └──REST──▶ order-service :3002 ────┘ (резерв/возврат)  ──▶ MongoDB (orders)
```

| Сервис | Ответственность |
|---|---|
| `api-gateway` | GraphQL-схема, агрегация данных, лимит запросов, request-id, веб-интерфейс (`public/`) |
| `inventory-service` | каталог, остатки, резервы («всё или ничего», идемпотентно) |
| `order-service` | заказы, сага создания/отмены, жизненный цикл статусов |

Без переменной `MONGO_URL` сервисы работают с хранилищем в памяти (удобно для разработки и тестов).

## Быстрый старт

```bash
npm run install:all        # зависимости всех сервисов
npm run typecheck          # tsc в строгом режиме
npm test                   # 18 тестов: модульные + сквозной (e2e)

# Весь стек в контейнерах (MongoDB + 3 сервиса)
docker compose up --build  # UI и GraphQL: http://localhost:4000
node scripts/seed.mjs      # демонстрационные товары
node scripts/bench.mjs http://localhost:4000/graphql 2000 50 read   # замер задержек
```

Локально без Docker (три терминала, из `services/<имя>`):

```bash
PORT=3001 npm run dev
PORT=3002 INVENTORY_URL=http://localhost:3001 npm run dev
PORT=4000 INVENTORY_URL=http://localhost:3001 ORDERS_URL=http://localhost:3002 npm run dev
```

## Kubernetes

Манифесты в `k8s/` содержат плейсхолдеры `IMAGE_PREFIX` и `IMAGE_TAG` (подставляет Jenkins, см. `Jenkinsfile`).

```bash
kubectl apply -f k8s/namespace.yaml -f k8s/mongo.yaml
for s in inventory-service order-service api-gateway; do
  sed "s#IMAGE_PREFIX#registry.example.com/shop#; s#IMAGE_TAG#latest#" k8s/$s.yaml | kubectl apply -f -
done
kubectl apply -f k8s/ingress.yaml
```

## Пример запроса

```graphql
mutation {
  createOrder(customer: {name: "Иван", email: "ivan@example.com"},
              items: [{productId: "<id>", quantity: 3}]) {
    status total items { name quantity product { stock lowStock } }
  }
}
```

## Диаграммы

`docs/diagrams/` — PNG и SVG; исходники в `docs/diagrams/src` (Graphviz `.dot`, `seq.py` для диаграммы последовательности).
Схема GraphQL: `docs/schema.graphql` (генерируется `npx tsx scripts/export-schema.ts`).

## Ограничения MVP

Нет аутентификации, метрик и размыкателя цепи; возможен «зависший» заказ PENDING при падении процесса
между резервом и записью статуса (нужны outbox/сверка); поле `OrderItem.product` порождает N+1 запросов
(нужен DataLoader); MongoDB — один экземпляр без репликации.
