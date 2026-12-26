import { toScreen, type Camera, type Point, type Size } from './camera.ts';
import { linksOf } from './graph.ts';
import type { Scene } from './renderer.ts';
import type { Theme } from './types.ts';

/** Kept between the label and the edge of the view, in CSS pixels. */
const MARGIN = 6;

export type LabelFrame = {
  readonly scene: Scene;
  /** The node to name. Without one, there is no text at all. */
  readonly node: number | undefined;
  /** Nodes that the label should leave visible. */
  readonly avoid: Iterable<number>;
  readonly camera: Camera;
  readonly size: Size;
  readonly theme: Theme;
};

export type Label = { readonly update: (frame: LabelFrame) => void };

type Circle = Point & { readonly radius: number };

/**
 * The spot around a node, as the label's top left corner, that covers the
 * fewest of the other nodes and stays inside the view.
 */
export const placeLabel = (
  node: Circle,
  others: readonly Circle[],
  label: Size,
  view: Size,
): Point => {
  const { x, y, radius } = node;
  const aside = radius * 1.6 + 6;
  const [right, left] = [x + aside, x - aside - label.width];
  const [above, below] = [y - radius - label.height, y + radius];
  const middle = x - label.width / 2;
  const spots = [
    { x: right, y: above },
    { x: right, y: below },
    { x: left, y: above },
    { x: left, y: below },
    { x: middle, y: above - radius * 2.2 },
    { x: middle, y: below + radius * 2.2 },
  ];
  const clamp = (value: number, max: number) =>
    Math.max(MARGIN, Math.min(max - MARGIN, value));

  let best = spots[0]!;
  let lowest = Infinity;
  for (const spot of spots) {
    const inside = {
      x: clamp(spot.x, view.width - label.width),
      y: clamp(spot.y, view.height - label.height),
    };
    const covered = others.filter(
      (other) =>
        other.x > inside.x - other.radius &&
        other.x < inside.x + label.width + other.radius &&
        other.y > inside.y - other.radius &&
        other.y < inside.y + label.height + other.radius,
    ).length;
    const moved = Math.abs(inside.x - spot.x) + Math.abs(inside.y - spot.y);
    const cost = covered + moved / 10;
    if (cost < lowest) {
      best = inside;
      lowest = cost;
    }
  }
  return best;
};

/** The text of the traced node, as an element over the canvas. */
export const createLabel = (parent: HTMLElement): Label => {
  const element = document.createElement('div');
  element.style.cssText =
    'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;padding:6px 10px';
  element.hidden = true;
  element.setAttribute('role', 'status');
  const name = document.createElement('strong');
  name.style.display = 'block';
  const detail = document.createElement('span');
  element.append(name, detail);
  parent.append(element);

  return {
    update: ({ scene, node, avoid, camera, size, theme }) => {
      element.hidden = node === undefined;
      if (node === undefined) return;
      const { graph, positions, styles } = scene;
      const { id, label = id, kind } = graph.nodes[node]!;
      const links = `${linksOf(graph.incoming, node).length} in, ${linksOf(graph.outgoing, node).length} out`;
      name.textContent = label;
      detail.textContent = kind === undefined ? links : `${kind}, ${links}`;
      element.style.font = theme.labelFont;
      element.style.color = theme.labelColor;
      element.style.background = theme.labelBackground;
      element.style.border = `1px solid ${theme.labelBorder}`;

      const circle = (index: number): Circle => ({
        ...toScreen(camera, size, {
          x: positions[index * 2]!,
          y: positions[index * 2 + 1]!,
        }),
        radius: styles.nodeRadii[index]! * camera.zoom,
      });
      const own = circle(node);
      const { x, y } = placeLabel(
        { ...own, radius: Math.max(own.radius, 7) },
        Array.from(avoid, circle),
        { width: element.offsetWidth, height: element.offsetHeight },
        size,
      );
      // Follows its node out of sight instead of sticking to the edge.
      const visible =
        own.x >= 0 && own.y >= 0 && own.x <= size.width && own.y <= size.height;
      element.style.visibility = visible ? 'visible' : 'hidden';
      element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    },
  };
};
