import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGraphView,
  type GraphView,
  type GraphViewOptions,
} from '../../src/index.ts';

const WIDTH = 400;
const HEIGHT = 300;

// Fitting centers on (0, 0) at the maximum zoom of 1.5.
const graph = {
  nodes: [
    { id: 'left', x: -100, y: 0 },
    { id: 'right', x: 100, y: 0 },
    { id: 'alone', x: 0, y: 60 },
    { id: 'top', x: 0, y: -60 },
  ],
  links: [{ source: 'left', target: 'right' }],
};
const LEFT = { x: 50, y: 150 };
const RIGHT = { x: 350, y: 150 };
const ALONE = { x: 200, y: 240 };
const EMPTY = { x: 200, y: 150 };

const plain = {
  background: '#000',
  gridColor: 'transparent',
  linkColor: '#0f0',
  palette: ['#0f0'],
  linkCurvature: 0,
  glow: 0,
  dimmedOpacity: 0,
  markerColor: 'transparent',
};

/** Only node cores are lit up beyond their own color. */
const PIN = [expect.any(Number), 255, expect.any(Number)];

let container: HTMLElement;
let view: GraphView | undefined;

const show = (options: Partial<GraphViewOptions> = {}) => {
  view = createGraphView(container, {
    graph,
    animate: false,
    theme: plain,
    ...options,
  });
  return view;
};

const nextFrames = async (count = 3) => {
  for (let i = 0; i < count; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** Reads a pixel in the same frame it was drawn, before it is presented. */
const pixelAt = async ({ x, y }: { x: number; y: number }) => {
  await nextFrames();
  const canvas = view!.element.querySelector('canvas')!;
  const gl = canvas.getContext('webgl2')!;
  const pixel = new Uint8Array(4);
  // Leaves the current frame. A draw still queued in it would swallow the
  // request below, and the read would come a frame after the drawing.
  await new Promise((resolve) => setTimeout(resolve));
  view!.setTheme({}); // Asks for a redraw.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => {
      const ratio = canvas.width / WIDTH;
      // WebGL counts rows from the bottom.
      const row = canvas.height - 1 - Math.floor(y * ratio);
      const { RGBA, UNSIGNED_BYTE } = gl;
      gl.readPixels(x * ratio, row, 1, 1, RGBA, UNSIGNED_BYTE, pixel);
      resolve();
    }),
  );
  return Array.from(pixel.subarray(0, 3));
};

const pointer = (
  type: string,
  { x, y }: { x: number; y: number },
  pointerId = 1,
) => {
  const box = view!.element.getBoundingClientRect();
  view!.element.dispatchEvent(
    new PointerEvent(type, {
      clientX: box.left + x,
      clientY: box.top + y,
      pointerId,
      button: 0,
      bubbles: true,
    }),
  );
};

const click = (point: { x: number; y: number }) => {
  pointer('pointerdown', point);
  pointer('pointerup', point);
};

beforeEach(() => {
  container = document.createElement('div');
  container.style.cssText = `width:${WIDTH}px;height:${HEIGHT}px`;
  document.body.append(container);
  // Synthetic pointers have nothing to capture.
  vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue();
});

afterEach(() => {
  view?.destroy();
  view = undefined;
  container.remove();
  vi.restoreAllMocks();
});

describe('drawing', () => {
  it('draws nodes and links where the layout puts them', async () => {
    show();
    expect(await pixelAt(LEFT)).toEqual(PIN);
    expect(await pixelAt(RIGHT)).toEqual(PIN);
    expect((await pixelAt(EMPTY))[1]).toBeGreaterThan(20);
    expect(await pixelAt({ x: 200, y: 100 })).toEqual([0, 0, 0]);
  });

  it('dims what a trace leaves out', async () => {
    show().trace('left');
    expect(await pixelAt(RIGHT)).toEqual(PIN);
    expect((await pixelAt(ALONE))[1]).toBeLessThan(60);
  });

  it('applies a new theme to what is already drawn', async () => {
    show().setTheme({ palette: ['#f00'] });
    expect(await pixelAt(LEFT)).toEqual([
      255,
      expect.any(Number),
      expect.any(Number),
    ]);
  });

  it('uses a custom layout', async () => {
    show({ layout: () => Float32Array.of(0, 0, 100, 0, 0, 60, -100, -60) });
    expect(await pixelAt(EMPTY)).toEqual(PIN);
  });

  it('draws only once while nothing moves', async () => {
    const drawn = vi.spyOn(
      WebGL2RenderingContext.prototype,
      'drawArraysInstanced',
    );
    show();
    await nextFrames();
    drawn.mockClear();
    await nextFrames(5);
    expect(drawn).not.toHaveBeenCalled();

    view!.destroy();
    show({ animate: true });
    await nextFrames(5);
    // The grid, links and nodes, on every frame.
    expect(drawn.mock.calls.length).toBeGreaterThanOrEqual(9);
  });

  it('moves light along links in the color of the node they leave', async () => {
    show({
      animate: true,
      theme: { ...plain, linkColor: '#000', flowColor: 'source', glow: 1 },
    });
    const greens = async () => {
      const values: number[] = [];
      for (let x = 100; x <= 300; x += 10) {
        values.push((await pixelAt({ x, y: EMPTY.y }))[1]!);
      }
      return values;
    };
    const before = await greens();
    // Dark string, with at least one light somewhere along it.
    expect(Math.min(...before)).toBeLessThan(20);
    expect(Math.max(...before)).toBeGreaterThan(60);
    expect(await greens()).not.toEqual(before);
  });

  it('marks and names only the traced node', async () => {
    show({ theme: { ...plain, markerColor: '#f00' } });
    await nextFrames();
    const label = view!.element.querySelector<HTMLElement>('[role=status]')!;
    expect(label.hidden).toBe(true);

    view!.trace('left');
    await nextFrames();
    expect(label.hidden).toBe(false);
    expect(label.innerText).toContain('left');
    expect(label.innerText).toContain('0 in, 1 out');
    // Somewhere on the way up from the node, the ring is crossed.
    let reddest = 0;
    for (let y = LEFT.y - 60; y < LEFT.y - 18; y++) {
      reddest = Math.max(reddest, (await pixelAt({ x: LEFT.x, y }))[0]!);
    }
    expect(reddest).toBeGreaterThan(150);

    view!.trace(undefined);
    await nextFrames();
    expect(label.hidden).toBe(true);
  });

  it('draws again after the browser drops the WebGL context', async () => {
    show();
    await nextFrames();
    const canvas = view!.element.querySelector('canvas')!;
    const extension = canvas
      .getContext('webgl2')!
      .getExtension('WEBGL_lose_context')!;
    const restored = new Promise((resolve) =>
      canvas.addEventListener('webglcontextrestored', resolve, { once: true }),
    );
    canvas.addEventListener('webglcontextlost', () =>
      setTimeout(() => extension.restoreContext()),
    );
    extension.loseContext();
    await restored;
    expect(await pixelAt(LEFT)).toEqual(PIN);
  });
});

describe('interaction', () => {
  it('traces a clicked node, and clears it on a second click', async () => {
    const onTraceChange = vi.fn();
    const onNodeClick = vi.fn();
    show({ onTraceChange, onNodeClick });
    await nextFrames();

    click(LEFT);
    expect(onNodeClick).toHaveBeenCalledWith(graph.nodes[0]);
    expect(onTraceChange).toHaveBeenLastCalledWith({
      nodeId: 'left',
      nodeIds: ['left', 'right'],
      linkIndices: [0],
    });
    click(LEFT);
    expect(onTraceChange).toHaveBeenLastCalledWith(undefined);
    expect(onTraceChange).toHaveBeenCalledTimes(2);
  });

  it('pans on drag without counting it as a click', async () => {
    const onNodeClick = vi.fn();
    show({ onNodeClick });
    await nextFrames();
    pointer('pointerdown', LEFT);
    pointer('pointermove', { x: LEFT.x + 40, y: LEFT.y });
    pointer('pointerup', { x: LEFT.x + 40, y: LEFT.y });
    expect(onNodeClick).not.toHaveBeenCalled();
    expect(await pixelAt({ x: LEFT.x + 40, y: LEFT.y })).toEqual(PIN);
  });

  it('pinches around the middle of two fingers', async () => {
    const onNodeClick = vi.fn();
    show({ onNodeClick });
    await nextFrames();
    pointer('pointerdown', { x: 150, y: 150 }, 1);
    pointer('pointerdown', { x: 250, y: 150 }, 2);
    pointer('pointermove', { x: 175, y: 150 }, 1);
    pointer('pointermove', { x: 225, y: 150 }, 2);
    pointer('pointerup', { x: 175, y: 150 }, 1);
    pointer('pointerup', { x: 225, y: 150 }, 2);
    // Half the spread is half the zoom, so 150px from the middle becomes 75.
    expect(await pixelAt({ x: 125, y: 150 })).toEqual(PIN);
    expect(onNodeClick).not.toHaveBeenCalled();
  });

  it('zooms with the wheel around the pointer', async () => {
    show();
    await nextFrames();
    const box = view!.element.getBoundingClientRect();
    const wheel = new WheelEvent('wheel', {
      deltaY: -400,
      clientX: box.left + LEFT.x,
      clientY: box.top + LEFT.y,
      cancelable: true,
    });
    view!.element.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(await pixelAt(LEFT)).toEqual(PIN);
    // The other nodes moved away from the pointer.
    expect(await pixelAt(ALONE)).toEqual([0, 0, 0]);
  });

  it('reports hovering once per node', async () => {
    const onNodeHover = vi.fn();
    show({ onNodeHover });
    await nextFrames();
    pointer('pointermove', LEFT);
    pointer('pointermove', { x: LEFT.x + 1, y: LEFT.y });
    pointer('pointermove', EMPTY);
    expect(onNodeHover.mock.calls).toEqual([[graph.nodes[0]], [undefined]]);
  });

  it('works from the keyboard', async () => {
    const onTraceChange = vi.fn();
    show({ onTraceChange }).trace('left');
    await nextFrames();
    const press = (key: string) =>
      view!.element.dispatchEvent(new KeyboardEvent('keydown', { key }));
    press('Escape');
    expect(onTraceChange).toHaveBeenLastCalledWith(undefined);
    press('ArrowLeft');
    expect(await pixelAt({ x: LEFT.x + 60, y: LEFT.y })).toEqual(PIN);
    press('0');
    expect(await pixelAt(LEFT)).toEqual(PIN);
  });
});

describe('lifecycle', () => {
  it('fits once a hidden container gets a size', async () => {
    container.style.display = 'none';
    show();
    await nextFrames();
    container.style.display = 'block';
    await nextFrames();
    expect(await pixelAt(LEFT)).toEqual(PIN);
  });

  it('replaces the graph and drops the trace', async () => {
    const onTraceChange = vi.fn();
    show({ onTraceChange }).trace('left');
    view!.setGraph({ nodes: [{ id: 'only' }], links: [] });
    expect(onTraceChange).toHaveBeenLastCalledWith(undefined);
    expect(await pixelAt(EMPTY)).toEqual(PIN);
    expect(() => view!.trace('left')).toThrow('no node with id "left"');
  });

  it('accepts an empty graph', async () => {
    show({ graph: { nodes: [], links: [] } });
    expect(await pixelAt(EMPTY)).toEqual([0, 0, 0]);
  });

  it('leaves the page alone when the graph is invalid', () => {
    expect(() =>
      show({ graph: { nodes: [], links: [{ source: 'a', target: 'b' }] } }),
    ).toThrow('not a node id');
    expect(() => show({ layout: () => new Float32Array(1) })).toThrow(
      'expected two per node',
    );
    expect(container.childElementCount).toBe(0);
  });

  it('cleans up after itself', async () => {
    const onNodeClick = vi.fn();
    const { element, destroy } = show({ onNodeClick });
    await nextFrames();
    destroy();
    expect(container.childElementCount).toBe(0);
    element.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
    element.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    expect(onNodeClick).not.toHaveBeenCalled();
  });
});
