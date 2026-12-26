import type { Graph, GraphLink, GraphNode } from './types.ts';

/**
 * Links grouped by node in two flat arrays: the links of node `n` are
 * `links[offsets[n]]` up to `links[offsets[n + 1]]`.
 */
export type Adjacency = {
  readonly offsets: Uint32Array;
  readonly links: Uint32Array;
};

/** A validated graph with nodes and links addressed by number. */
export type IndexedGraph<NodeData = unknown, LinkData = unknown> = {
  readonly nodes: readonly GraphNode<NodeData>[];
  readonly links: readonly GraphLink<LinkData>[];
  readonly indexById: ReadonlyMap<string, number>;
  readonly sources: Uint32Array;
  readonly targets: Uint32Array;
  readonly outgoing: Adjacency;
  readonly incoming: Adjacency;
};

const groupByNode = (nodeCount: number, endpoints: Uint32Array): Adjacency => {
  const offsets = new Uint32Array(nodeCount + 1);
  for (const node of endpoints) offsets[node + 1]!++;
  for (let n = 0; n < nodeCount; n++) offsets[n + 1]! += offsets[n]!;

  const next = offsets.slice();
  const links = new Uint32Array(endpoints.length);
  endpoints.forEach((node, link) => {
    links[next[node]!++] = link;
  });
  return { offsets, links };
};

/** Links attached to `node` in one direction. */
export const linksOf = (adjacency: Adjacency, node: number): Uint32Array =>
  adjacency.links.subarray(
    adjacency.offsets[node]!,
    adjacency.offsets[node + 1]!,
  );

/**
 * Validates a graph and indexes it for traversal and drawing.
 *
 * @throws When two nodes share an id, or a link names a node that isn't there.
 */
export const indexGraph = <NodeData, LinkData>(
  graph: Graph<NodeData, LinkData>,
): IndexedGraph<NodeData, LinkData> => {
  const { nodes, links } = graph;
  const indexById = new Map<string, number>();
  nodes.forEach((node, index) => {
    if (indexById.has(node.id)) {
      throw new Error(`redstring: duplicate node id "${node.id}"`);
    }
    indexById.set(node.id, index);
  });

  const resolve = (id: string, end: string, link: number): number => {
    const index = indexById.get(id);
    if (index === undefined) {
      throw new Error(
        `redstring: links[${link}].${end} is "${id}", which is not a node id`,
      );
    }
    return index;
  };

  const sources = new Uint32Array(links.length);
  const targets = new Uint32Array(links.length);
  links.forEach((link, index) => {
    sources[index] = resolve(link.source, 'source', index);
    targets[index] = resolve(link.target, 'target', index);
  });

  return {
    nodes,
    links,
    indexById,
    sources,
    targets,
    outgoing: groupByNode(nodes.length, sources),
    incoming: groupByNode(nodes.length, targets),
  };
};
