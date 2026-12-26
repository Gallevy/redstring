import { linksOf, type IndexedGraph } from './graph.ts';
import type { TraceDirection } from './types.ts';

/** What a trace reached, each with how many steps away it is. */
export type IndexedTrace = {
  /** The traced node itself is 0 steps away. */
  readonly nodes: ReadonlyMap<number, number>;
  /** Links attached to the traced node are 1 step away. */
  readonly links: ReadonlyMap<number, number>;
};

const walk = (
  graph: IndexedGraph,
  start: number,
  direction: 'downstream' | 'upstream',
  depth: number,
): IndexedTrace => {
  const adjacency =
    direction === 'downstream' ? graph.outgoing : graph.incoming;
  const farEnds = direction === 'downstream' ? graph.targets : graph.sources;
  const nodes = new Map([[start, 0]]);
  const links = new Map<number, number>();

  // A Map visits entries added during iteration, so it doubles as the queue.
  for (const [node, steps] of nodes) {
    if (steps >= depth) break;
    for (const link of linksOf(adjacency, node)) {
      const end = farEnds[link]!;
      links.set(link, steps + 1);
      if (!nodes.has(end)) nodes.set(end, steps + 1);
    }
  }
  return { nodes, links };
};

const nearest = (
  a: ReadonlyMap<number, number>,
  b: ReadonlyMap<number, number>,
): ReadonlyMap<number, number> => {
  const result = new Map(a);
  for (const [item, steps] of b) {
    result.set(item, Math.min(steps, result.get(item) ?? Infinity));
  }
  return result;
};

/** Everything within `depth` steps of `start`, including through cycles. */
export const traceFrom = (
  graph: IndexedGraph,
  start: number,
  direction: TraceDirection,
  depth = Infinity,
): IndexedTrace => {
  if (direction !== 'both') return walk(graph, start, direction, depth);
  const down = walk(graph, start, 'downstream', depth);
  const up = walk(graph, start, 'upstream', depth);
  return {
    nodes: nearest(down.nodes, up.nodes),
    links: nearest(down.links, up.links),
  };
};
