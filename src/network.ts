import type { Layout } from './layout.ts';

export type NetworkLayoutOptions = {
  /** Roughly how far apart linked nodes end up, in world units. */
  readonly spacing?: number;
};

/** One size of the graph: the graph itself, or a summary of a bigger one. */
type Level = {
  readonly count: number;
  readonly sources: Uint32Array;
  readonly targets: Uint32Array;
  /** How many nodes of the original graph each node stands for. */
  readonly masses: Float32Array;
};

/** Below this many nodes, a graph untangles well from any start. */
const SMALLEST = 50;
/** Most nodes that a summary merges into one. */
const MAX_MERGED = 4;
/** Links pull harder the longer they are, up to this many times `spacing`. */
const MAX_STRETCH = 2.5;
/** How strongly nodes are drawn to the middle: wider than it is tall. */
const PULL = { x: 0.7, y: 1.3 };

const createRandom = () => {
  let seed = 5;
  return () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
};

const degreesOf = ({ count, sources, targets }: Level): Uint32Array => {
  const degrees = new Uint32Array(count);
  for (const node of sources) degrees[node]!++;
  for (const node of targets) degrees[node]!++;
  return degrees;
};

/** Merges neighbors, and says which node of the summary each one went to. */
const summarize = (level: Level): { summary: Level; parents: Uint32Array } => {
  const { count, sources, targets, masses } = level;
  const offsets = new Uint32Array(count + 1);
  degreesOf(level).forEach((degree, node) => {
    offsets[node + 1] = offsets[node]! + degree;
  });
  const next = offsets.slice();
  const neighbors = new Uint32Array(sources.length * 2);
  sources.forEach((source, link) => {
    const target = targets[link]!;
    neighbors[next[source]!++] = target;
    neighbors[next[target]!++] = source;
  });

  const unmerged = count;
  const parents = new Uint32Array(count).fill(unmerged);
  const merged: number[] = [];
  for (let node = 0; node < count; node++) {
    if (parents[node] !== unmerged) continue;
    const parent = merged.length;
    parents[node] = parent;
    let mass = masses[node]!;
    let members = 1;
    for (let i = offsets[node]!; i < offsets[node + 1]!; i++) {
      if (members === MAX_MERGED) break;
      const neighbor = neighbors[i]!;
      if (parents[neighbor] !== unmerged) continue;
      parents[neighbor] = parent;
      mass += masses[neighbor]!;
      members++;
    }
    merged.push(mass);
  }

  const kept = [...sources.keys()].filter(
    (link) => parents[sources[link]!] !== parents[targets[link]!],
  );
  return {
    parents,
    summary: {
      count: merged.length,
      sources: Uint32Array.from(kept, (link) => parents[sources[link]!]!),
      targets: Uint32Array.from(kept, (link) => parents[targets[link]!]!),
      masses: Float32Array.from(merged),
    },
  };
};

/**
 * Adds the push of every node on every other one to `forces`.
 *
 * Comparing all pairs would take minutes on a big graph. Instead, nodes go
 * into a square grid, summed up into ever coarser ones. Only nodes in touching
 * cells are compared one by one. Anything further pushes as a whole cell, and
 * the further it is, the coarser the grid it is taken from.
 */
const addRepulsion = (
  positions: Float32Array,
  masses: Float32Array,
  strength: number,
  forces: Float32Array,
  random: () => number,
): void => {
  const count = masses.length;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let node = 0; node < count; node++) {
    left = Math.min(left, positions[node * 2]!);
    right = Math.max(right, positions[node * 2]!);
    top = Math.min(top, positions[node * 2 + 1]!);
    bottom = Math.max(bottom, positions[node * 2 + 1]!);
  }
  // The grid lands somewhere else each time. Otherwise its lines would show in
  // the picture, as nodes lined up along them.
  const needed = Math.max(right - left, bottom - top) * 1.001 + 1;
  const extent = needed * (1.05 + random() * 0.4);
  left -= (extent - needed) * random();
  top -= (extent - needed) * random();
  const depth = Math.max(0, Math.ceil(Math.log2(Math.sqrt(count))));

  /** Per cell: mass, then the center of that mass. */
  const grids = Array.from(
    { length: depth + 1 },
    (_, level) => new Float32Array(4 ** level * 3),
  );
  const side = 2 ** depth;
  const finest = grids[depth]!;
  const cells = new Uint32Array(count);
  const starts = new Uint32Array(side * side + 1);
  for (let node = 0; node < count; node++) {
    const x = positions[node * 2]!;
    const y = positions[node * 2 + 1]!;
    const column = Math.floor(((x - left) / extent) * side);
    const row = Math.floor(((y - top) / extent) * side);
    const cell = row * side + column;
    const mass = masses[node]!;
    cells[node] = cell;
    starts[cell + 1]!++;
    finest[cell * 3]! += mass;
    finest[cell * 3 + 1]! += x * mass;
    finest[cell * 3 + 2]! += y * mass;
  }
  // Copies the nodes in the order of their cells. Reading neighbors in a row
  // is what keeps this fast once a graph outgrows the processor's cache.
  for (let cell = 0; cell < side * side; cell++) {
    starts[cell + 1]! += starts[cell]!;
  }
  const next = starts.slice();
  const order = new Uint32Array(count);
  const sorted = new Float64Array(count * 3);
  for (let node = 0; node < count; node++) {
    const at = next[cells[node]!]!++;
    order[at] = node;
    // Nodes in the same place still need a way to go.
    sorted[at * 3] = positions[node * 2]! + (node % 97) * 1e-3;
    sorted[at * 3 + 1] = positions[node * 2 + 1]!;
    sorted[at * 3 + 2] = masses[node]!;
  }
  for (let level = depth; level > 0; level--) {
    const width = 2 ** level;
    const [grid, coarser] = [grids[level]!, grids[level - 1]!];
    for (let cell = 0; cell < width * width; cell++) {
      const parent =
        (Math.floor(cell / width) >> 1) * (width / 2) + ((cell % width) >> 1);
      for (let part = 0; part < 3; part++) {
        coarser[parent * 3 + part]! += grid[cell * 3 + part]!;
      }
    }
  }
  for (const grid of grids) {
    for (let i = 0; i < grid.length; i += 3) {
      if (grid[i] === 0) continue;
      grid[i + 1]! /= grid[i]!;
      grid[i + 2]! /= grid[i]!;
    }
  }

  // Kept in an array, as numbers shared with a closure would be allocated anew
  // on every change, which made this about twice as slow.
  const push = new Float64Array(2);
  /** Adds the push at a point from cells too far for this level's near ones. */
  const pushFromLevel = (
    level: number,
    column: number,
    row: number,
    x: number,
    y: number,
  ) => {
    const width = 2 ** level;
    const grid = grids[level]!;
    let pushX = 0;
    let pushY = 0;
    const startColumn = Math.max(0, ((column >> 1) - 1) * 2);
    const endColumn = Math.min(width - 1, ((column >> 1) + 1) * 2 + 1);
    const startRow = Math.max(0, ((row >> 1) - 1) * 2);
    const endRow = Math.min(width - 1, ((row >> 1) + 1) * 2 + 1);
    for (let r = startRow; r <= endRow; r++) {
      for (let c = startColumn; c <= endColumn; c++) {
        if (Math.abs(c - column) < 2 && Math.abs(r - row) < 2) continue;
        const at = (r * width + c) * 3;
        const mass = grid[at]!;
        if (mass === 0) continue;
        const dx = x - grid[at + 1]!;
        const dy = y - grid[at + 2]!;
        const force = (strength * mass) / (dx * dx + dy * dy + 1);
        pushX += dx * force;
        pushY += dy * force;
      }
    }
    push[0]! += pushX;
    push[1]! += pushY;
  };

  // Far pushes hardly differ within a cell, so they are worked out per cell.
  let fields = new Float32Array(2);
  for (let level = 1; level < depth; level++) {
    const width = 2 ** level;
    const grid = grids[level]!;
    const finer = new Float32Array(width * width * 2);
    for (let cell = 0; cell < width * width; cell++) {
      if (grid[cell * 3] === 0) continue;
      const column = cell % width;
      const row = Math.floor(cell / width);
      const parent = (row >> 1) * (width / 2) + (column >> 1);
      push[0] = fields[parent * 2]!;
      push[1] = fields[parent * 2 + 1]!;
      pushFromLevel(
        level,
        column,
        row,
        grid[cell * 3 + 1]!,
        grid[cell * 3 + 2]!,
      );
      finer[cell * 2] = push[0];
      finer[cell * 2 + 1] = push[1];
    }
    fields = finer;
  }

  for (let at = 0; at < count; at++) {
    const node = order[at]!;
    const x = sorted[at * 3]!;
    const y = sorted[at * 3 + 1]!;
    const column = cells[node]! % side;
    const row = Math.floor(cells[node]! / side);
    const parent = (row >> 1) * (side / 2) + (column >> 1);
    push.fill(0);
    if (depth > 0) {
      push[0] = fields[parent * 2]!;
      push[1] = fields[parent * 2 + 1]!;
      pushFromLevel(depth, column, row, x, y);
    }
    let pushX = push[0]!;
    let pushY = push[1]!;
    for (let r = Math.max(0, row - 1); r <= Math.min(side - 1, row + 1); r++) {
      // Cells next to each other hold nodes next to each other.
      const start = starts[r * side + Math.max(0, column - 1)]!;
      const end = starts[r * side + Math.min(side - 1, column + 1) + 1]!;
      for (let other = start; other < end; other++) {
        if (other === at) continue;
        const dx = x - sorted[other * 3]!;
        const dy = y - sorted[other * 3 + 1]!;
        const squared = dx * dx + dy * dy + 1;
        // Twice as strong close by, to keep nodes off each other.
        const near = squared < strength * 0.3 ? 2 : 1;
        const force = (strength * near * sorted[other * 3 + 2]!) / squared;
        pushX += dx * force;
        pushY += dy * force;
      }
    }
    forces[node * 2]! += pushX;
    forces[node * 2 + 1]! += pushY;
  }
};

/** Moves the nodes of one level until links and pushes balance out. */
const untangle = (
  level: Level,
  positions: Float32Array,
  spacing: number,
  fromScratch: boolean,
  random: () => number,
): void => {
  const { count, sources, targets, masses } = level;
  const degrees = degreesOf(level);
  const total = masses.reduce((sum, mass) => sum + mass, 0);
  // A node that stands for four needs the room of four.
  const length = spacing * Math.sqrt(total / count);
  const forces = new Float32Array(count * 2);
  const turns = Math.round(
    Math.min(200, Math.max(14, 4000 / Math.sqrt(count))),
  );

  for (let turn = 0; turn < turns; turn++) {
    forces.fill(0);
    addRepulsion(positions, masses, spacing * spacing, forces, random);
    sources.forEach((source, link) => {
      const target = targets[link]!;
      const dx = positions[target * 2]! - positions[source * 2]!;
      const dy = positions[target * 2 + 1]! - positions[source * 2 + 1]!;
      const ends = Math.min(degrees[source]!, degrees[target]!);
      // Limited, or links across the whole graph would crush its middle.
      const stretch = Math.min(
        MAX_STRETCH,
        Math.sqrt(dx * dx + dy * dy) / length,
      );
      const tug = stretch * (total / count / Math.sqrt(Math.max(1, ends)));
      forces[source * 2]! += dx * tug;
      forces[source * 2 + 1]! += dy * tug;
      forces[target * 2]! -= dx * tug;
      forces[target * 2 + 1]! -= dy * tug;
    });
    // Steps shrink towards the end, so that the picture settles.
    const cooling = 1 - turn / turns;
    const maxStep = length * (fromScratch ? 1.1 : 0.45) * cooling + 0.5;
    for (let node = 0; node < count; node++) {
      const x = forces[node * 2]! - positions[node * 2]! * PULL.x;
      const y = forces[node * 2 + 1]! - positions[node * 2 + 1]! * PULL.y;
      const size = Math.sqrt(x * x + y * y) + 0.01;
      const step = Math.min(size * 0.1, maxStep) / size;
      positions[node * 2]! += x * step;
      positions[node * 2 + 1]! += y * step;
    }
  }
};

/**
 * Lays the graph out as a network: linked nodes pull together and all nodes
 * push each other away, so groups and hubs show up wherever links run.
 *
 * It untangles a small summary of the graph first and adds detail from there,
 * which gets the overall shape right in few steps. The same graph always gets
 * the same picture.
 */
export const networkLayout = ({
  spacing = 64,
}: NetworkLayoutOptions = {}): Layout => {
  return (graph) => {
    const random = createRandom();
    const levels: Level[] = [
      {
        count: graph.nodes.length,
        sources: graph.sources,
        targets: graph.targets,
        masses: new Float32Array(graph.nodes.length).fill(1),
      },
    ];
    const parentsOf: Uint32Array[] = [];
    while (levels.at(-1)!.count > SMALLEST) {
      const { summary, parents } = summarize(levels.at(-1)!);
      // Without enough links left to merge along, more rounds won't help.
      if (summary.count > parents.length * 0.9) break;
      levels.push(summary);
      parentsOf.push(parents);
    }

    // An even spiral, which has no direction that the result could inherit.
    const coarsest = levels.at(-1)!;
    const radius = spacing * Math.sqrt(graph.nodes.length / coarsest.count);
    let positions = new Float32Array(coarsest.count * 2);
    for (let node = 0; node < coarsest.count; node++) {
      const angle = node * 2.399_963;
      const distance = radius * Math.sqrt(node);
      positions[node * 2] = Math.cos(angle) * distance;
      positions[node * 2 + 1] = Math.sin(angle) * distance;
    }
    if (coarsest.count > 0)
      untangle(coarsest, positions, spacing, true, random);

    for (let index = levels.length - 2; index >= 0; index--) {
      const level = levels[index]!;
      const parents = parentsOf[index]!;
      const finer = new Float32Array(level.count * 2);
      const scatter =
        spacing * Math.sqrt(graph.nodes.length / level.count) * 0.8;
      for (let i = 0; i < finer.length; i++) {
        const parent = parents[i >> 1]!;
        finer[i] =
          positions[parent * 2 + (i % 2)]! + (random() - 0.5) * scatter;
      }
      positions = finer;
      untangle(level, positions, spacing, false, random);
    }
    return positions;
  };
};
