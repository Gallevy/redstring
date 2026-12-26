import type { Graph } from '../src/index.ts';

const layer = (kind: string, labels: string) =>
  labels.split(' ').map((id) => ({ id, kind }));

const calls = (source: string, targets: string) =>
  targets.split(' ').map((target) => ({ source, target }));

/** An imaginary bookshop, from its pages down to its tables. */
export const bookshop: Graph = {
  nodes: [
    ...layer('page', 'home search book-details cart checkout account'),
    ...layer(
      'widget',
      'header book-card reviews price-tag cart-summary address-form order-list',
    ),
    ...layer(
      'endpoint',
      'GET/books GET/book GET/reviews GET/price POST/cart POST/order GET/orders GET/profile',
    ),
    ...layer('service', 'catalog pricing ordering customers'),
    ...layer('table', 'books ratings prices orders people'),
  ],
  links: [
    ...calls('home', 'header book-card'),
    ...calls('search', 'header book-card GET/books'),
    ...calls('book-details', 'header reviews price-tag GET/book'),
    ...calls('cart', 'header cart-summary'),
    ...calls('checkout', 'cart-summary address-form POST/order'),
    ...calls('account', 'header order-list address-form'),
    ...calls('header', 'GET/profile'),
    ...calls('book-card', 'price-tag GET/book'),
    ...calls('reviews', 'GET/reviews'),
    ...calls('price-tag', 'GET/price'),
    ...calls('cart-summary', 'POST/cart GET/price'),
    ...calls('address-form', 'GET/profile'),
    ...calls('order-list', 'GET/orders'),
    ...calls('GET/books', 'catalog'),
    ...calls('GET/book', 'catalog'),
    ...calls('GET/reviews', 'catalog'),
    ...calls('GET/price', 'pricing'),
    ...calls('POST/cart', 'ordering'),
    ...calls('POST/order', 'ordering'),
    ...calls('GET/orders', 'ordering'),
    ...calls('GET/profile', 'customers'),
    ...calls('catalog', 'books ratings'),
    ...calls('pricing', 'prices catalog'),
    ...calls('ordering', 'orders pricing customers'),
    ...calls('customers', 'people'),
  ],
};

/** The same graph for the same size, so runs can be compared. */
export const generateGraph = (nodeCount: number): Graph => {
  const kinds = ['page', 'widget', 'endpoint', 'service', 'table'];
  const perKind = Math.floor(nodeCount / kinds.length);
  let seed = 1;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const nodes = kinds.flatMap((kind) =>
    Array.from({ length: perKind }, (_, index) => ({
      id: `${kind}-${index}`,
      kind,
    })),
  );
  const links = kinds.slice(1).flatMap((kind, previous) =>
    Array.from({ length: perKind * 3 }, (_, index) => {
      const source = index % perKind;
      const drift = Math.round((random() - 0.5) * Math.min(perKind, 40));
      const target = Math.min(perKind - 1, Math.max(0, source + drift));
      return {
        source: `${kinds[previous]}-${source}`,
        target: `${kind}-${target}`,
      };
    }),
  );
  return { nodes, links };
};
