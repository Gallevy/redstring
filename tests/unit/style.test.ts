import { describe, expect, it } from 'vitest';
import { indexGraph } from '../../src/graph.ts';
import { defaultTheme, parseColor, resolveStyles } from '../../src/style.ts';

describe('parseColor', () => {
  it('reads every supported form', () => {
    expect(parseColor('#f00')).toEqual([1, 0, 0, 1]);
    expect(parseColor('#0000ff')).toEqual([0, 0, 1, 1]);
    expect(parseColor('#00ff0000')).toEqual([0, 1, 0, 0]);
    expect(parseColor('transparent')).toEqual([0, 0, 0, 0]);
  });

  it('rejects anything else by name', () => {
    expect(() => parseColor('tomato')).toThrow('"tomato"');
  });
});

describe('resolveStyles', () => {
  const graph = indexGraph({
    nodes: [
      { id: 'a', kind: 'x' },
      { id: 'b', kind: 'y' },
      { id: 'c', kind: 'x' },
    ],
    links: [{ source: 'a', target: 'b' }],
  });
  const theme = { ...defaultTheme, palette: ['#f00', '#00f'] };

  it('gives each kind its own color', () => {
    const { nodeColors } = resolveStyles(graph, theme, {});
    expect([...nodeColors]).toEqual([1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1]);
  });

  it('blends a link between its nodes unless it has a color', () => {
    expect([...resolveStyles(graph, theme, {}).linkColors]).toEqual([
      1, 0, 0, 1, 0, 0, 1, 1,
    ]);
    const styled = resolveStyles(graph, theme, {
      linkStyle: () => ({ color: '#0f0', width: 4 }),
    });
    expect([...styled.linkColors]).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
    expect(styled.linkWidths[0]).toBe(4);
  });

  it('lets nodeStyle override part of a style', () => {
    const styles = resolveStyles(graph, theme, {
      nodeStyle: (node) => (node.id === 'a' ? { radius: 20 } : {}),
    });
    expect([...styles.nodeRadii]).toEqual([20, 7, 7]);
    expect(Array.from(styles.nodeColors.subarray(0, 4))).toEqual([1, 0, 0, 1]);
  });
});
