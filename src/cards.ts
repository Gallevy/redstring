import { toScreen, type Bounds, type Camera, type Size } from './camera.ts';
import type { IndexedGraph } from './graph.ts';
import type { Theme } from './types.ts';

/** A paper card per node, hanging from the node by its top edge. */
export type Cards = {
  /** Width, then height, per node, in world units. */
  readonly sizes: Float32Array;
  /** Tilt per node, in radians. */
  readonly angles: Float32Array;
};

/** How far below the top edge the pin goes in. Also in shaders.ts. */
const PIN_INSET = 9;
const HEIGHT = 50;
const PADDING = 12;
const MIN_WIDTH = 72;
const MAX_WIDTH = 190;
const MAX_TILT = 0.05;
const KIND_SCALE = 0.62;
/** Text smaller than this many pixels isn't worth drawing. */
const MIN_TEXT_PIXELS = 5;
const MAX_TEXTS = 800;
const FONT_SIZE = 14;

/** The theme's font at another size, since text scales with the cards. */
const fontAt = (font: string, pixels: number): string =>
  font.replace(/[\d.]+px/, `${pixels}px`);

const labelOf = (graph: IndexedGraph, node: number): string => {
  const { id, label = id } = graph.nodes[node]!;
  return label;
};

export const createCards = (
  graph: IndexedGraph,
  theme: Theme,
  context: CanvasRenderingContext2D,
): Cards => {
  const sizes = new Float32Array(graph.nodes.length * 2);
  context.font = fontAt(theme.labelFont, FONT_SIZE);
  for (const node of graph.nodes.keys()) {
    const text = context.measureText(labelOf(graph, node)).width;
    sizes[node * 2] = Math.min(
      MAX_WIDTH,
      Math.max(MIN_WIDTH, text + PADDING * 2),
    );
    sizes[node * 2 + 1] = HEIGHT;
  }
  return {
    sizes,
    // Irregular enough to look placed by hand, yet the same every time.
    angles: Float32Array.from(
      graph.nodes,
      (_, node) => Math.sin(node * 12.9898 + 4) * MAX_TILT,
    ),
  };
};

/** Makes room for the cards that hang from the nodes along the edges. */
export const withCards = (bounds: Bounds, cards: Cards | undefined): Bounds =>
  cards
    ? {
        minX: bounds.minX - MAX_WIDTH / 4,
        minY: bounds.minY - PIN_INSET,
        maxX: bounds.maxX + MAX_WIDTH / 4,
        maxY: bounds.maxY + HEIGHT,
      }
    : bounds;

/** Whether a world point is on the card of the node at `x`, `y`. */
export const isOnCard = (
  cards: Cards,
  node: number,
  dx: number,
  dy: number,
): boolean => {
  const angle = -cards.angles[node]!;
  const x = dx * Math.cos(angle) - dy * Math.sin(angle);
  const y = dx * Math.sin(angle) + dy * Math.cos(angle);
  return (
    Math.abs(x) <= cards.sizes[node * 2]! / 2 &&
    y >= -PIN_INSET &&
    y <= cards.sizes[node * 2 + 1]! - PIN_INSET
  );
};

export type CardTextFrame = {
  readonly graph: IndexedGraph;
  readonly positions: Float32Array;
  readonly cards: Cards;
  readonly camera: Camera;
  readonly size: Size;
  readonly theme: Theme;
  /** When set, the text on every other card is dimmed along with it. */
  readonly only: ReadonlySet<number> | undefined;
};

/** Writes on the cards, and returns whether they are big enough to read. */
export const drawCardText = (
  context: CanvasRenderingContext2D,
  frame: CardTextFrame,
): boolean => {
  const { graph, positions, cards, camera, size, theme, only } = frame;
  const { zoom } = camera;
  if (FONT_SIZE * zoom < MIN_TEXT_PIXELS) return false;

  const font = fontAt(theme.labelFont, FONT_SIZE);
  const kindFont = fontAt(theme.labelFont, FONT_SIZE * KIND_SCALE);
  const margin = MAX_WIDTH * zoom;
  let written = 0;

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = theme.labelColor;
  for (const node of graph.nodes.keys()) {
    if (written >= MAX_TEXTS) break;
    const { x, y } = toScreen(camera, size, {
      x: positions[node * 2]!,
      y: positions[node * 2 + 1]!,
    });
    const hidden =
      x < -margin ||
      y < -margin ||
      x > size.width + margin ||
      y > size.height + margin;
    if (hidden) continue;

    written++;
    const strength = only && !only.has(node) ? 0.2 : 1;
    const width = cards.sizes[node * 2]! - PADDING * 2;
    context.save();
    context.translate(x, y);
    context.rotate(cards.angles[node]!);
    context.scale(zoom, zoom);
    context.globalAlpha = strength * 0.7;
    context.font = kindFont;
    context.fillText((graph.nodes[node]!.kind ?? '').toUpperCase(), 0, 15);
    context.globalAlpha = strength;
    context.font = font;
    context.fillText(labelOf(graph, node), 0, 28, width);
    context.restore();
  }
  context.textAlign = 'start';
  return true;
};
