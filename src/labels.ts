import { toScreen, type Camera, type Size } from './camera.ts';
import type { Scene } from './renderer.ts';
import type { Theme } from './types.ts';

const MAX_LABELS = 150;
/** Bounds the work per redraw when most labels don't fit. */
const MAX_ATTEMPTS = 1500;
/** Below this many pixels, a node is too small to deserve a label. */
const MIN_NODE_RADIUS = 3.5;
const LINE_HEIGHT = 16;

type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Nodes from most to least connected, which is the order they get labels. */
export const labelOrder = ({ graph }: Scene): Uint32Array => {
  const degree = (node: number) =>
    graph.outgoing.offsets[node + 1]! -
    graph.outgoing.offsets[node]! +
    graph.incoming.offsets[node + 1]! -
    graph.incoming.offsets[node]!;
  return Uint32Array.from(graph.nodes.keys()).sort(
    (a, b) => degree(b) - degree(a) || a - b,
  );
};

export type LabelFrame = {
  readonly scene: Scene;
  readonly order: Uint32Array;
  readonly camera: Camera;
  readonly size: Size;
  readonly theme: Theme;
  /** When set, only these nodes are labeled, plus the pinned ones. */
  readonly only: ReadonlySet<number> | undefined;
  /** Nodes labeled first and at any zoom level. */
  readonly pinned: readonly number[];
};

/** Draws the labels that fit and returns how many did. */
export const drawLabels = (
  context: CanvasRenderingContext2D,
  frame: LabelFrame,
): number => {
  const { scene, order, camera, size, theme, only, pinned } = frame;
  const boxes: Box[] = [];
  let attempts = 0;

  context.clearRect(0, 0, size.width, size.height);
  context.font = theme.labelFont;
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 4;
  context.strokeStyle = theme.labelHalo;
  context.fillStyle = theme.labelColor;

  const place = (node: number, always: boolean) => {
    const radius = scene.styles.nodeRadii[node]! * camera.zoom;
    if (!always && radius < MIN_NODE_RADIUS) return;
    const { x, y } = toScreen(camera, size, {
      x: scene.positions[node * 2]!,
      y: scene.positions[node * 2 + 1]!,
    });
    if (x < 0 || y < 0 || x > size.width || y > size.height) return;

    attempts++;
    const { id, label = id } = scene.graph.nodes[node]!;
    const left = x + radius + 6;
    const box = {
      left,
      top: y - LINE_HEIGHT / 2,
      right: left + context.measureText(label).width,
      bottom: y + LINE_HEIGHT / 2,
    };
    if (boxes.some((other) => overlaps(box, other))) return;
    boxes.push(box);
    context.strokeText(label, left, y);
    context.fillText(label, left, y);
  };

  for (const node of pinned) place(node, true);
  for (const node of order) {
    if (boxes.length >= MAX_LABELS || attempts >= MAX_ATTEMPTS) break;
    if (pinned.includes(node) || (only && !only.has(node))) continue;
    place(node, false);
  }
  return boxes.length;
};
