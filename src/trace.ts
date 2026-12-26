import { linksOf, type IndexedGraph } from './graph.ts';
import type { TraceDirection } from './types.ts';

export type IndexedTrace = {
  readonly nodes: ReadonlySet<number>;
  readonly links: ReadonlySet<number>;
};

const walk = (
  graph: IndexedGraph,
  start: number,
  direction: 'downstream' | 'upstream',
): IndexedTrace => {
  const adjacency =
    direction === 'downstream' ? graph.outgoing : graph.incoming;
  const farEnds = direction === 'downstream' ? graph.targets : graph.sources;
  const nodes = new Set([start]);
  const links = new Set<number>();

  // A Set visits entries added during iteration, so it doubles as the queue.
  for (const node of nodes) {
    for (const link of linksOf(adjacency, node)) {
      links.add(link);
      nodes.add(farEnds[link]!);
    }
  }
  return { nodes, links };
};

/** Everything reachable from `start`, including through cycles. */
export const traceFrom = (
  graph: IndexedGraph,
  start: number,
  direction: TraceDirection,
): IndexedTrace => {
  if (direction !== 'both') return walk(graph, start, direction);
  const down = walk(graph, start, 'downstream');
  const up = walk(graph, start, 'upstream');
  return {
    nodes: new Set([...down.nodes, ...up.nodes]),
    links: new Set([...down.links, ...up.links]),
  };
};
