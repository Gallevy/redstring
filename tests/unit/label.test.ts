import { describe, expect, it } from 'vitest';
import { placeLabel } from '../../src/label.ts';

const view = { width: 400, height: 300 };
const label = { width: 100, height: 40 };
const node = { x: 200, y: 150, radius: 10 };

describe('placeLabel', () => {
  it('sits next to the node when nothing is in the way', () => {
    expect(placeLabel(node, [], label, view)).toEqual({ x: 222, y: 100 });
  });

  it('moves to where it covers no other node', () => {
    const spot = placeLabel(
      node,
      [
        { x: 260, y: 120, radius: 10 },
        { x: 260, y: 180, radius: 10 },
      ],
      label,
      view,
    );
    expect(spot).toEqual({ x: 78, y: 100 });
  });

  it('stays inside the view', () => {
    const { x, y } = placeLabel({ x: 395, y: 5, radius: 10 }, [], label, view);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + label.width).toBeLessThanOrEqual(view.width);
    expect(y).toBeGreaterThanOrEqual(0);
  });
});
