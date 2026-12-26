import { linksOf, type IndexedGraph } from './graph.ts';

/** Returns `[x0, y0, x1, y1, ...]` in world units, one pair per node. */
export type Layout = (graph: IndexedGraph) => Float32Array;

export type LayeredLayoutOptions = {
  /** Horizontal distance between layers. */
  readonly layerGap?: number;
  /** Vertical distance between the nodes of one layer. */
  readonly nodeGap?: number;
  /** Distance between the columns of a wrapped layer. Defaults to `nodeGap`. */
  readonly columnGap?: number;
  /**
   * A layer with more nodes than this wraps into several columns. By default
   * it grows with the graph, to keep the picture from getting very wide.
   */
  readonly maxPerColumn?: number;
  /** Passes that pull linked nodes level with each other. */
  readonly orderingPasses?: number;
};

/**
 * Finds the links that close a cycle, using an iterative depth-first walk so
 * that a long chain can't overflow the call stack.
 */
const findBackLinks = (graph: IndexedGraph): ReadonlySet<number> => {
  const state = new Uint8Array(graph.nodes.length); // 1: on the path, 2: done
  const backLinks = new Set<number>();

  for (let root = 0; root < graph.nodes.length; root++) {
    if (state[root] !== 0) continue;
    const path = [{ node: root, next: 0 }];
    state[root] = 1;
    while (path.length > 0) {
      const top = path[path.length - 1]!;
      const link = linksOf(graph.outgoing, top.node)[top.next++];
      if (link === undefined) {
        state[top.node] = 2;
        path.pop();
        continue;
      }
      const target = graph.targets[link]!;
      if (state[target] === 1) backLinks.add(link);
      if (state[target] === 0) {
        state[target] = 1;
        path.push({ node: target, next: 0 });
      }
    }
  }
  return backLinks;
};

/** Longest distance from a node nothing points at, ignoring cycles. */
export const assignLayers = (graph: IndexedGraph): Uint32Array => {
  const backLinks = findBackLinks(graph);
  const layers = new Uint32Array(graph.nodes.length);
  const waiting = new Uint32Array(graph.nodes.length);
  graph.targets.forEach((target, link) => {
    if (!backLinks.has(link)) waiting[target]!++;
  });

  const ready = [...waiting.keys()].filter((node) => waiting[node] === 0);
  for (const node of ready) {
    for (const link of linksOf(graph.outgoing, node)) {
      if (backLinks.has(link)) continue;
      const target = graph.targets[link]!;
      layers[target] = Math.max(layers[target]!, layers[node]! + 1);
      if (--waiting[target]! === 0) ready.push(target);
    }
  }
  return layers;
};

/**
 * Lays the graph out left to right, so links mostly point rightwards: callers
 * on one side, whatever they end up depending on at the other.
 */
export const layeredLayout = (options: LayeredLayoutOptions = {}): Layout => {
  const {
    layerGap = 220,
    nodeGap = 46,
    columnGap = nodeGap,
    orderingPasses = 6,
  } = options;

  return (graph) => {
    const maxPerColumn =
      options.maxPerColumn ??
      Math.max(40, Math.ceil(Math.sqrt(graph.nodes.length) * 1.2));
    const layerOf = assignLayers(graph);
    const layers: number[][] = [];
    layerOf.forEach((layer, node) => {
      (layers[layer] ??= []).push(node);
    });

    // Where a node sits in its layer, from 0 to 1, so that layers of different
    // sizes can be compared.
    const place = new Float64Array(graph.nodes.length);
    const updatePlaces = (layer: readonly number[]) =>
      layer.forEach((node, index) => {
        place[node] = (index + 0.5) / layer.length;
      });
    layers.forEach(updatePlaces);

    const averageNeighbor = (node: number, forward: boolean): number => {
      const links = linksOf(forward ? graph.incoming : graph.outgoing, node);
      const ends = forward ? graph.sources : graph.targets;
      if (links.length === 0) return place[node]!;
      return (
        links.reduce((sum, link) => sum + place[ends[link]!]!, 0) / links.length
      );
    };

    for (let pass = 0; pass < orderingPasses; pass++) {
      const forward = pass % 2 === 0;
      for (const layer of forward ? layers : [...layers].reverse()) {
        const wanted = new Map(
          layer.map((node) => [node, averageNeighbor(node, forward)]),
        );
        layer.sort((a, b) => wanted.get(a)! - wanted.get(b)! || a - b);
        updatePlaces(layer);
      }
    }

    const positions = new Float32Array(graph.nodes.length * 2);
    let x = 0;
    for (const layer of layers) {
      const columns = Math.ceil(layer.length / maxPerColumn);
      const rows = Math.ceil(layer.length / columns);
      layer.forEach((node, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        positions[node * 2] = x + column * columnGap;
        // Neighboring columns are offset so their links don't overlap.
        positions[node * 2 + 1] =
          (row - (rows - 1) / 2 + column / columns) * nodeGap;
      });
      x += (columns - 1) * columnGap + layerGap;
    }
    return positions;
  };
};

/** Positions supplied on the nodes, or `undefined` unless all of them are. */
export const suppliedPositions = (
  graph: IndexedGraph,
): Float32Array | undefined => {
  const positions = new Float32Array(graph.nodes.length * 2);
  for (const [index, { x, y }] of graph.nodes.entries()) {
    if (x === undefined || y === undefined) return undefined;
    positions[index * 2] = x;
    positions[index * 2 + 1] = y;
  }
  return positions;
};
