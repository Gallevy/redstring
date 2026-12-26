import { describe, expect, it } from 'vitest';
import { indexGraph, linksOf } from '../../src/graph.ts';
import { traceFrom } from '../../src/trace.ts';

const graphOf = (ids: string, links: string) =>
  indexGraph({
    nodes: [...ids].map((id) => ({ id })),
    links: links
      .split(' ')
      .filter(Boolean)
      .map(([source, target]) => ({ source: source!, target: target! })),
  });

describe('indexGraph', () => {
  it('groups links by node in both directions', () => {
    const graph = graphOf('abc', 'ab ac bc');
    expect([...linksOf(graph.outgoing, 0)]).toEqual([0, 1]);
    expect([...linksOf(graph.outgoing, 2)]).toEqual([]);
    expect([...linksOf(graph.incoming, 2)]).toEqual([1, 2]);
  });

  it('accepts an empty graph', () => {
    expect(graphOf('', '').nodes).toHaveLength(0);
  });

  it('rejects duplicate ids', () => {
    expect(() => graphOf('aa', '')).toThrow('duplicate node id "a"');
  });

  it('names the link and the end that points nowhere', () => {
    expect(() => graphOf('ab', 'ab ax')).toThrow('links[1].target is "x"');
  });
});

describe('traceFrom', () => {
  // a -> b -> d, c -> b, and e on its own.
  const graph = graphOf('abcde', 'ab bd cb');

  it('follows links downstream', () => {
    const trace = traceFrom(graph, 1, 'downstream');
    expect([...trace.nodes.keys()]).toEqual([1, 3]);
    expect([...trace.links.keys()]).toEqual([1]);
  });

  it('follows links upstream', () => {
    const trace = traceFrom(graph, 1, 'upstream');
    expect([...trace.nodes.keys()]).toEqual([1, 0, 2]);
  });

  it('leaves out the other callers of a shared dependency', () => {
    const trace = traceFrom(graph, 0, 'both');
    expect([...trace.nodes.keys()]).toEqual([0, 1, 3]);
  });

  it('counts steps, and stops after as many as asked', () => {
    const chain = graphOf('abcd', 'ab bc cd');
    const trace = traceFrom(chain, 1, 'both', 1);
    expect(trace.nodes).toEqual(
      new Map([
        [1, 0],
        [2, 1],
        [0, 1],
      ]),
    );
    expect([...trace.links.keys()]).toEqual([1, 0]);
  });

  it('ends on cycles and self links', () => {
    const cyclic = graphOf('abc', 'ab bc ca aa');
    expect(traceFrom(cyclic, 0, 'both').nodes.size).toBe(3);
    expect(traceFrom(cyclic, 0, 'both').links.size).toBe(4);
  });
});
