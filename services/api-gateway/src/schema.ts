/** Контракт публичного API (GraphQL Schema Definition Language). */
export const typeDefs = /* GraphQL */ `
  enum OrderStatus {
    PENDING
    CONFIRMED
    PAID
    SHIPPED
    DELIVERED
    CANCELLED
    REJECTED
  }

  type Product {
    id: ID!
    sku: String!
    name: String!
    description: String!
    price: Float!
    stock: Int!
    reorderLevel: Int!
    lowStock: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  type Customer {
    name: String!
    email: String!
  }

  type OrderItem {
    productId: ID!
    sku: String!
    name: String!
    unitPrice: Float!
    quantity: Int!
    lineTotal: Float!
    "Актуальные данные товара (запрашиваются у сервиса склада)"
    product: Product
  }

  type Order {
    id: ID!
    customer: Customer!
    items: [OrderItem!]!
    total: Float!
    status: OrderStatus!
    rejectionReason: String
    createdAt: String!
    updatedAt: String!
  }

  input ProductInput {
    sku: String!
    name: String!
    description: String
    price: Float!
    stock: Int
    reorderLevel: Int
  }

  input ProductPatchInput {
    name: String
    description: String
    price: Float
    reorderLevel: Int
  }

  input CustomerInput {
    name: String!
    email: String!
  }

  input OrderItemInput {
    productId: ID!
    quantity: Int!
  }

  type Query {
    products(search: String, lowStockOnly: Boolean): [Product!]!
    product(id: ID!): Product
    orders(status: OrderStatus): [Order!]!
    order(id: ID!): Order
  }

  type Mutation {
    createProduct(input: ProductInput!): Product!
    updateProduct(id: ID!, input: ProductPatchInput!): Product!
    adjustStock(productId: ID!, delta: Int!): Product!
    createOrder(customer: CustomerInput!, items: [OrderItemInput!]!): Order!
    updateOrderStatus(id: ID!, status: OrderStatus!): Order!
  }
`;
