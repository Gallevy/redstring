/** `x`/`y` is the world point at the center; `zoom` is CSS pixels per unit. */
export type Camera = {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
};

export type Size = { readonly width: number; readonly height: number };
export type Point = { readonly x: number; readonly y: number };
export type Bounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

const MIN_ZOOM = 0.001;
const MAX_ZOOM = 20;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const toScreen = (camera: Camera, size: Size, point: Point): Point => ({
  x: (point.x - camera.x) * camera.zoom + size.width / 2,
  y: (point.y - camera.y) * camera.zoom + size.height / 2,
});

export const toWorld = (camera: Camera, size: Size, point: Point): Point => ({
  x: (point.x - size.width / 2) / camera.zoom + camera.x,
  y: (point.y - size.height / 2) / camera.zoom + camera.y,
});

export const pan = (camera: Camera, dx: number, dy: number): Camera => ({
  ...camera,
  x: camera.x - dx / camera.zoom,
  y: camera.y - dy / camera.zoom,
});

/** Zooms while keeping the world point under `anchor` where it is. */
export const zoomAt = (
  camera: Camera,
  size: Size,
  anchor: Point,
  factor: number,
): Camera => {
  const zoom = clamp(camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  const world = toWorld(camera, size, anchor);
  return {
    x: world.x - (anchor.x - size.width / 2) / zoom,
    y: world.y - (anchor.y - size.height / 2) / zoom,
    zoom,
  };
};

/** Bounds of all positions, or of just the given nodes. */
export const boundsOf = (
  positions: Float32Array,
  nodes: Iterable<number> = Array.from(
    { length: positions.length / 2 },
    (_, node) => node,
  ),
): Bounds => {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const node of nodes) {
    const x = positions[node * 2]!;
    const y = positions[node * 2 + 1]!;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return minX === Infinity
    ? { minX: 0, minY: 0, maxX: 0, maxY: 0 }
    : { minX, minY, maxX, maxY };
};

const MAX_FIT_ZOOM = 1.5;

/** The camera that shows all of `bounds`, without magnifying small graphs. */
export const fitCamera = (bounds: Bounds, size: Size): Camera => {
  // Wider at the sides, where labels stick out of the graph.
  const padding = {
    x: Math.min(110, size.width * 0.12),
    y: Math.min(48, size.height * 0.12),
  };
  const zoom = Math.min(
    (size.width - padding.x * 2) / Math.max(1, bounds.maxX - bounds.minX),
    (size.height - padding.y * 2) / Math.max(1, bounds.maxY - bounds.minY),
  );
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    zoom: clamp(zoom, MIN_ZOOM, MAX_FIT_ZOOM),
  };
};
