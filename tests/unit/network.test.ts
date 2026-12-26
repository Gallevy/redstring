import { describe, expect, it } from 'vitest';
import { indexGraph } from '../../src/graph.ts';
import { networkLayout } from '../../src/network.ts';
import { generateGraph } from '../../demo/graphs.ts';

const distance = (positions: Float32Array, a: number, b: number) =>
  Math.hypot(
    positions[a * 2]! - positions[b * 2]!,
    positions[a * 2 + 1]! - positions[b * 2 + 1]!,
  );

describe('networkLayout', () => {
  it('puts linked nodes closer together than others', () => {
    const graph = indexGraph(generateGraph(2000));
    const positions = networkLayout()(graph);
    expect(positions.every(Number.isFinite)).toBe(true);

    const mean = (values: readonly number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;
    const linked = mean(
      Array.from(graph.sources, (source, link) =>
        distance(positions, source, graph.targets[link]!),
      ),
    );
    const any = mean(
      Array.from({ length: 1000 }, (_, node) =>
        distance(positions, node, node + 1000),
      ),
    );
    expect(linked).toBeLessThan(any / 3);
  });

  it('keeps nodes off each other', () => {
    const positions = networkLayout()(indexGraph(generateGraph(400)));
    let touching = 0;
    for (let a = 0; a < 400; a++) {
      for (let b = a + 1; b < 400; b++) {
        if (distance(positions, a, b) < 12) touching++;
      }
    }
    expect(touching).toBeLessThan(8);
  });

  it('does not line nodes up in columns', () => {
    const positions = networkLayout()(indexGraph(generateGraph(400)));
    const columns = new Map<number, number>();
    for (let node = 0; node < 400; node++) {
      const column = Math.round(positions[node * 2]! / 4);
      columns.set(column, (columns.get(column) ?? 0) + 1);
    }
    expect(Math.max(...columns.values())).toBeLessThan(8);
  });

  it('has no overall direction, unlike layers', () => {
    const graph = indexGraph(generateGraph(400));
    const positions = networkLayout()(graph);
    const rightwards = [...graph.sources].filter(
      (source, link) =>
        positions[graph.targets[link]! * 2]! > positions[source * 2]!,
    ).length;
    expect(rightwards / graph.links.length).toBeGreaterThan(0.35);
    expect(rightwards / graph.links.length).toBeLessThan(0.65);
  });

  it('gives the same graph the same picture', () => {
    const run = () => networkLayout()(indexGraph(generateGraph(300)));
    expect(run()).toEqual(run());
  });

  it('scales with the spacing', () => {
    const width = (spacing: number) =>
      Math.max(...networkLayout({ spacing })(indexGraph(generateGraph(200))));
    expect(width(128) / width(64)).toBeGreaterThan(1.6);
  });

  it('handles graphs without links or without nodes', () => {
    const layout = networkLayout();
    const nodes = Array.from({ length: 200 }, (_, id) => ({ id: `${id}` }));
    const loose = layout(indexGraph({ nodes, links: [] }));
    expect(loose.every(Number.isFinite)).toBe(true);
    expect(new Set(loose).size).toBeGreaterThan(300);
    expect(layout(indexGraph({ nodes: [], links: [] }))).toHaveLength(0);
    const self = {
      nodes: [{ id: 'a' }],
      links: [{ source: 'a', target: 'a' }],
    };
    expect(layout(indexGraph(self)).every(Number.isFinite)).toBe(true);
  });
});
