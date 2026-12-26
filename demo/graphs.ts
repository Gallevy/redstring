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

const WORDS =
  'billing search basket profile stock review coupon address invoice shipping catalog session rating refund banner gallery wishlist order price tax'.split(
    ' ',
  );
const FORMS = [
  { kind: 'view', suffix: 'page' },
  { kind: 'widget', suffix: 'panel' },
  { kind: 'client', suffix: 'query' },
  { kind: 'service', suffix: 'worker' },
  { kind: 'event', suffix: 'topic' },
  { kind: 'store', suffix: 'table' },
];

/**
 * An invented network with what real ones have: groups that mostly know each
 * other, a few hubs that everything uses, loops, and pairs that call each
 * other. It is the same graph for the same size, so runs can be compared.
 */
export const generateGraph = (nodeCount: number): Graph => {
  let seed = 29 + nodeCount;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const below = (limit: number) => Math.floor(random() * limit);

  const groupCount = Math.round(1.5 + Math.sqrt(nodeCount) * 0.62);
  const hubCount = Math.max(2, Math.round(Math.sqrt(nodeCount) / 9));
  // Every link adds both its ends to their group's list. Picking from it
  // favors nodes that already have many links, which is how hubs grow.
  const ends = Array.from({ length: groupCount }, (): number[] => []);
  const groupOf: number[] = [];
  const seen = new Set<number>();
  const pairs: { source: number; target: number }[] = [];
  const link = (source: number, target: number) => {
    const key = source * nodeCount + target;
    if (source === target || seen.has(key)) return;
    seen.add(key);
    pairs.push({ source, target });
    ends[groupOf[source]!]!.push(source);
    ends[groupOf[target]!]!.push(target);
  };
  const linkEitherWay = (a: number, b: number) =>
    random() < 0.5 ? link(a, b) : link(b, a);

  const nodes = Array.from({ length: nodeCount }, (_, node) => {
    const group =
      node < groupCount ? node : Math.floor(groupCount * random() ** 1.5);
    groupOf.push(group);
    const known = ends[group]!;
    if (known.length > 0) {
      linkEitherWay(node, known[below(known.length)]!);
      if (random() < 0.42) linkEitherWay(node, known[below(known.length)]!);
    } else {
      known.push(node);
    }
    const form = FORMS[below(FORMS.length)]!;
    const word = WORDS[(group * 7 + below(9)) % WORDS.length]!;
    return { id: `${word}-${form.suffix}-${node + 1}`, kind: form.kind };
  });

  for (let node = 0; node < nodeCount; node++) {
    if (random() < 0.13) link(node, below(Math.min(hubCount, nodeCount)));
    if (random() < 0.15) {
      const other = ends[(groupOf[node]! + 1 + below(3)) % groupCount]!;
      if (other.length > 0) link(node, other[below(other.length)]!);
    }
  }
  const returning = pairs.filter(() => random() < 0.07);
  for (const { source, target } of returning) link(target, source);
  return {
    nodes,
    links: pairs.map(({ source, target }) => ({
      source: nodes[source]!.id,
      target: nodes[target]!.id,
    })),
  };
};
