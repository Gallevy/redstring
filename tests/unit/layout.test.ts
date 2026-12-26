import { describe, expect, it } from 'vitest';
import { detectiveBoard } from '../../src/looks.ts';
import { indexGraph } from '../../src/graph.ts';
import {
  assignLayers,
  layeredLayout,
  suppliedPositions,
} from '../../src/layout.ts';
import { bookshop, generateGraph } from '../../demo/graphs.ts';

const chain = (length: number) =>
  indexGraph({
    nodes: Array.from({ length }, (_, index) => ({ id: `${index}` })),
    links: Array.from({ length: length - 1 }, (_, index) => ({
      source: `${index}`,
      target: `${index + 1}`,
    })),
  });

const pairs = (positions: Float32Array) =>
  Array.from(
    { length: positions.length / 2 },
    (_, node) => `${positions[node * 2]},${positions[node * 2 + 1]}`,
  );

describe('assignLayers', () => {
  it('uses the longest path', () => {
    const graph = indexGraph({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      links: [
        { source: 'a', target: 'c' },
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
      ],
    });
    expect([...assignLayers(graph)]).toEqual([0, 1, 2]);
  });

  it('ignores the link that closes a cycle', () => {
    const graph = indexGraph({
      nodes: [{ id: 'a' }, { id: 'b' }],
      links: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
        { source: 'b', target: 'b' },
      ],
    });
    expect([...assignLayers(graph)]).toEqual([0, 1]);
  });

  it('survives chains deeper than the call stack', () => {
    expect(assignLayers(chain(50_000)).at(-1)).toBe(49_999);
  });
});

describe('layeredLayout', () => {
  it('points every link of an acyclic graph rightwards', () => {
    const graph = indexGraph(bookshop);
    const positions = layeredLayout()(graph);
    graph.sources.forEach((source, link) => {
      expect(positions[graph.targets[link]! * 2]!).toBeGreaterThan(
        positions[source * 2]!,
      );
    });
  });

  it('never puts two nodes in one place, even in wrapped layers', () => {
    const positions = layeredLayout({ maxPerColumn: 7 })(
      indexGraph(generateGraph(500)),
    );
    expect(new Set(pairs(positions)).size).toBe(500);
  });

  it('gives the same graph the same picture', () => {
    const run = () => layeredLayout()(indexGraph(generateGraph(300)));
    expect(run()).toEqual(run());
  });

  it('handles an empty graph', () => {
    expect(layeredLayout()(indexGraph({ nodes: [], links: [] }))).toHaveLength(
      0,
    );
  });
});

describe('detectiveBoard', () => {
  it('scatters cards without letting them cover each other', () => {
    const positions = detectiveBoard.layout(indexGraph(generateGraph(300)));
    for (let a = 0; a < 300; a++) {
      for (let b = a + 1; b < 300; b++) {
        const dx = Math.abs(positions[a * 2]! - positions[b * 2]!);
        const dy = Math.abs(positions[a * 2 + 1]! - positions[b * 2 + 1]!);
        // A typical card is 130 wide and 50 high.
        expect(dx > 130 || dy > 50).toBe(true);
      }
    }
  });
});

describe('suppliedPositions', () => {
  const positionsOf = (nodes: { id: string; x?: number; y?: number }[]) =>
    suppliedPositions(indexGraph({ nodes, links: [] }));

  it('reads them when every node has one', () => {
    expect(positionsOf([{ id: 'a', x: 1, y: 2 }])).toEqual(
      Float32Array.of(1, 2),
    );
  });

  it('is undefined as soon as one is missing', () => {
    expect(positionsOf([{ id: 'a', x: 0, y: 0 }, { id: 'b' }])).toBeUndefined();
  });
});
