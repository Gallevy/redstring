import { describe, expect, it } from 'vitest';
import {
  boundsOf,
  fitCamera,
  pan,
  toScreen,
  toWorld,
  zoomAt,
} from '../../src/camera.ts';
import { createPicker } from '../../src/picking.ts';

const size = { width: 800, height: 600 };
const camera = { x: 10, y: -20, zoom: 2 };

describe('camera', () => {
  it('converts to the screen and back', () => {
    const point = { x: 33, y: 44 };
    expect(toWorld(camera, size, toScreen(camera, size, point))).toEqual(point);
  });

  it('pans with the pointer', () => {
    expect(pan(camera, 20, -10)).toEqual({ x: 0, y: -15, zoom: 2 });
  });

  it('keeps the point under the pointer still while zooming', () => {
    const anchor = { x: 100, y: 500 };
    const zoomed = zoomAt(camera, size, anchor, 1.7);
    const before = toWorld(camera, size, anchor);
    const after = toWorld(zoomed, size, anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('fits everything, with the same room on both sides', () => {
    const bounds = boundsOf(Float32Array.of(-1000, 0, 3000, 500));
    const fitted = fitCamera(bounds, size);
    const left = toScreen(fitted, size, { x: -1000, y: 250 });
    const right = toScreen(fitted, size, { x: 3000, y: 250 });
    expect(left.x).toBeCloseTo(96);
    expect(right.x).toBeCloseTo(size.width - 96);
    expect(left.y).toBeCloseTo(size.height / 2);
  });

  it('does not magnify a small graph', () => {
    const bounds = boundsOf(Float32Array.of(0, 0, 10, 10));
    expect(fitCamera(bounds, size).zoom).toBe(1.5);
  });

  it('fits empty graphs and tiny containers without breaking', () => {
    const fitted = fitCamera(boundsOf(new Float32Array(0)), {
      width: 10,
      height: 10,
    });
    expect(Object.values(fitted).every(Number.isFinite)).toBe(true);
  });
});

describe('createPicker', () => {
  const picker = createPicker(
    Float32Array.of(0, 0, 12, 0, -500, 300),
    Float32Array.of(7, 7, 7),
  );

  it('picks the nearest of two overlapping nodes', () => {
    expect(picker.pick({ x: 5.5, y: 0 }, 0)).toBe(0);
    expect(picker.pick({ x: 6.5, y: 0 }, 0)).toBe(1);
  });

  it('misses empty space, unless the slack reaches', () => {
    expect(picker.pick({ x: -500, y: 310 }, 0)).toBeUndefined();
    expect(picker.pick({ x: -500, y: 310 }, 4)).toBe(2);
  });

  it('picks a card by its paper, but prefers a pin', () => {
    const cards = {
      sizes: Float32Array.of(100, 50, 100, 50),
      angles: new Float32Array(2),
    };
    const withCards = createPicker(
      Float32Array.of(0, 0, 60, 0),
      Float32Array.of(7, 7),
      cards,
    );
    expect(withCards.pick({ x: -40, y: 30 }, 0)).toBe(0);
    expect(withCards.pick({ x: 30, y: 30 }, 0)).toBe(1); // On both: the top one.
    expect(withCards.pick({ x: 2, y: 2 }, 0)).toBe(0);
    expect(withCards.pick({ x: -40, y: 45 }, 0)).toBeUndefined();
  });

  it('still finds nodes when the search area is huge', () => {
    expect(picker.pick({ x: -400, y: 300 }, 5000)).toBe(2);
  });
});
