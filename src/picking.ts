import type { Point } from './camera.ts';
import { isOnCard, type Cards } from './cards.ts';

export type NodePicker = {
  /**
   * The nearest node whose edge is within `slack` world units of `point`, or
   * else the topmost one whose card is under it.
   */
  readonly pick: (point: Point, slack: number) => number | undefined;
};

/** Buckets nodes into a grid so a lookup only visits the ones nearby. */
export const createPicker = (
  positions: Float32Array,
  radii: Float32Array,
  cards?: Cards,
): NodePicker => {
  const maxRadius = radii.reduce((max, radius) => Math.max(max, radius), 0);
  const cardReach = cards?.sizes.reduce((max, side) => Math.max(max, side), 0);
  const cellSize = Math.max(1, maxRadius * 4, cardReach ?? 0);
  const cells = new Map<string, number[]>();
  const cellOf = (value: number) => Math.floor(value / cellSize);

  radii.forEach((_, node) => {
    const key = `${cellOf(positions[node * 2]!)},${cellOf(positions[node * 2 + 1]!)}`;
    const cell = cells.get(key);
    if (cell) cell.push(node);
    else cells.set(key, [node]);
  });

  const distanceTo = (node: number, point: Point): number =>
    Math.hypot(
      positions[node * 2]! - point.x,
      positions[node * 2 + 1]! - point.y,
    );

  const nearest = (
    candidates: Iterable<number>,
    point: Point,
    slack: number,
  ) => {
    let best: number | undefined;
    let bestDistance = Infinity;
    let card: number | undefined;
    for (const node of candidates) {
      const distance = distanceTo(node, point);
      if (distance <= radii[node]! + slack && distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
      if (cards && node >= (card ?? 0)) {
        const dx = point.x - positions[node * 2]!;
        const dy = point.y - positions[node * 2 + 1]!;
        if (isOnCard(cards, node, dx, dy)) card = node;
      }
    }
    return best ?? card;
  };

  return {
    pick: (point, slack) => {
      const reach = Math.max(maxRadius + slack, cardReach ?? 0);
      const [left, right] = [cellOf(point.x - reach), cellOf(point.x + reach)];
      const [top, bottom] = [cellOf(point.y - reach), cellOf(point.y + reach)];
      // Zoomed far out, the search area can span more cells than there are
      // occupied ones, and checking every node is the cheaper way.
      if ((right - left + 1) * (bottom - top + 1) > cells.size) {
        return nearest(radii.keys(), point, slack);
      }
      const candidates: number[] = [];
      for (let column = left; column <= right; column++) {
        for (let row = top; row <= bottom; row++) {
          candidates.push(...(cells.get(`${column},${row}`) ?? []));
        }
      }
      return nearest(candidates, point, slack);
    },
  };
};
