import {
  boundsOf,
  fitCamera,
  pan,
  toWorld,
  zoomAt,
  type Camera,
  type Point,
  type Size,
} from './camera.ts';
import { indexGraph, type IndexedGraph } from './graph.ts';
import { createLabel } from './label.ts';
import { suppliedPositions, type Layout } from './layout.ts';
import { networkLayout } from './network.ts';
import { createPicker } from './picking.ts';
import { createRenderer, type Scene } from './renderer.ts';
import { defaultTheme, resolveStyles } from './style.ts';
import { traceFrom, type IndexedTrace } from './trace.ts';
import type {
  Graph,
  GraphLink,
  GraphNode,
  LinkStyle,
  NodeStyle,
  Theme,
  Trace,
  TraceDirection,
} from './types.ts';

export type GraphViewOptions<NodeData = unknown, LinkData = unknown> = {
  readonly graph: Graph<NodeData, LinkData>;
  /**
   * Places the nodes. By default the positions on the nodes are used when
   * every node has one, and `networkLayout()` otherwise.
   */
  readonly layout?: Layout;
  readonly theme?: Partial<Theme>;
  readonly nodeStyle?: (node: GraphNode<NodeData>) => Partial<NodeStyle>;
  readonly linkStyle?: (link: GraphLink<LinkData>) => Partial<LinkStyle>;
  /** Which way a trace follows links. Defaults to `both`. */
  readonly traceDirection?: TraceDirection;
  /**
   * How many steps a trace goes. In a well connected graph, following every
   * link reaches nearly everything, so this defaults to 2. `Infinity` follows
   * them all.
   */
  readonly traceDepth?: number;
  /** Whether clicking a node traces it. Defaults to `true`. */
  readonly traceOnClick?: boolean;
  /**
   * Whether light moves along the links. By default they do, unless the
   * person asked their system for reduced motion.
   */
  readonly animate?: boolean;
  /** Describes the graph to screen readers. */
  readonly ariaLabel?: string;
  readonly onNodeClick?: (node: GraphNode<NodeData>) => void;
  /** Called with `undefined` when the pointer leaves a node. */
  readonly onNodeHover?: (node: GraphNode<NodeData> | undefined) => void;
  /** Called with `undefined` when the trace is cleared. */
  readonly onTraceChange?: (trace: Trace | undefined) => void;
};

export type GraphView<NodeData = unknown, LinkData = unknown> = {
  /** The element added to the container. */
  readonly element: HTMLElement;
  /** Replaces the graph, clears the trace and fits the new graph. */
  readonly setGraph: (graph: Graph<NodeData, LinkData>) => void;
  /** Changes only the given parts of the theme. */
  readonly setTheme: (theme: Partial<Theme>) => void;
  /** Marks and names a node and lights up what it touches. `undefined` clears it. */
  readonly trace: (nodeId: string | undefined) => void;
  /** Brings the given nodes into view, or the whole graph without any. */
  readonly fit: (nodeIds?: readonly string[]) => void;
  /** Removes the view and frees its GPU memory. */
  readonly destroy: () => void;
};

/** Pointer travel, in CSS pixels, that turns a click into a drag. */
const DRAG_THRESHOLD = 4;
/** How far outside a node a click still counts, in CSS pixels. */
const PICK_SLACK = 5;

/** How long the ripple of a click lasts, in seconds. */
const RIPPLE_TIME = 0.6;
/** Time starts over every hour, as shaders lose precision on big numbers. */
const TIME_SPAN = 3600;

const createCanvas = (parent: HTMLElement): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;display:block';
  parent.append(canvas);
  return canvas;
};

/**
 * Draws a graph into `container`, filling it.
 *
 * @throws When the graph is invalid or the browser has no WebGL2.
 */
export const createGraphView = <NodeData = unknown, LinkData = unknown>(
  container: HTMLElement,
  options: GraphViewOptions<NodeData, LinkData>,
): GraphView<NodeData, LinkData> => {
  const {
    traceDirection = 'both',
    traceOnClick = true,
    traceDepth = 2,
    ariaLabel = 'Dependency graph',
  } = options;
  let theme: Theme = { ...defaultTheme, ...options.theme };

  const buildScene = (graph: IndexedGraph<NodeData, LinkData>) => {
    const layout: Layout =
      options.layout ??
      ((indexed) => suppliedPositions(indexed) ?? networkLayout()(indexed));
    const positions = layout(graph);
    if (positions.length !== graph.nodes.length * 2) {
      throw new Error(
        `redstring: layout returned ${positions.length} numbers for ${graph.nodes.length} nodes, expected two per node`,
      );
    }
    const scene = {
      graph,
      positions,
      styles: resolveStyles(graph, theme, options),
    };
    return {
      scene,
      picker: createPicker(positions, scene.styles.nodeRadii),
    };
  };

  // Everything that can throw on bad input runs before the page is touched.
  let built = buildScene(indexGraph(options.graph));

  const element = document.createElement('div');
  element.style.cssText =
    'position:relative;width:100%;height:100%;overflow:hidden;touch-action:none;user-select:none';
  element.tabIndex = 0;
  element.setAttribute('role', 'application');
  element.setAttribute('aria-label', ariaLabel);
  const canvas = createCanvas(element);
  const label = createLabel(element);
  let renderer = createRenderer(canvas);
  container.append(element);

  const listeners = new AbortController();
  const { signal } = listeners;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let size: Size = { width: 0, height: 0 };
  let camera: Camera = { x: 0, y: 0, zoom: 1 };
  let traced: { node: number; result: IndexedTrace; since: number } | undefined;
  let ripple: { position: Point; since: number } | undefined;
  let hovered: number | undefined;
  // Fitting needs a size, which a hidden container doesn't have yet.
  let fitWanted: Iterable<number> | 'all' | undefined = 'all';
  let onScreen = true;
  let contextLost = false;
  let labelStale = true;
  let frameRequest: number | undefined;

  const isAnimating = () => options.animate ?? !reducedMotion.matches;

  const drawFrame = (now: number) => {
    frameRequest = undefined;
    if (!onScreen || contextLost || size.width === 0 || size.height === 0) {
      return;
    }
    if (fitWanted !== undefined) {
      camera = fitCamera(
        boundsOf(
          built.scene.positions,
          fitWanted === 'all' ? undefined : fitWanted,
        ),
        size,
      );
      fitWanted = undefined;
      labelStale = true;
    }
    const animating = isAnimating();
    const { graph, positions, styles } = built.scene;
    // Without motion, whatever a click sets off is shown as already finished.
    const ageOf = (since: number) =>
      animating ? Math.max(0, now - since) / 1000 : RIPPLE_TIME;
    if (ripple && ageOf(ripple.since) >= RIPPLE_TIME) ripple = undefined;
    renderer.draw({
      camera,
      size,
      theme,
      time: animating ? (now / 1000) % TIME_SPAN : 0,
      marker: traced && {
        position: {
          x: positions[traced.node * 2]!,
          y: positions[traced.node * 2 + 1]!,
        },
        radius: styles.nodeRadii[traced.node]!,
        age: ageOf(traced.since),
      },
      ripple: ripple && {
        position: ripple.position,
        age: ageOf(ripple.since),
      },
    });
    if (labelStale) {
      label.update({
        scene: built.scene,
        node: traced?.node,
        avoid: traced?.result.nodes.keys() ?? [],
        camera,
        size,
        theme,
      });
      labelStale = false;
    }
    if (animating && graph.nodes.length > 0) requestDraw();
  };

  const requestDraw = () => {
    frameRequest ??= requestAnimationFrame(drawFrame);
  };

  const redraw = () => {
    labelStale = true;
    requestDraw();
  };

  const moveCamera = (next: Camera) => {
    camera = next;
    redraw();
  };

  const uploadTrace = () => {
    const { graph } = built.scene;
    // The nearest step is brightest. Further ones look as they normally do.
    const level = (
      members: ReadonlyMap<number, number> | undefined,
      count: number,
    ) => {
      const values = new Float32Array(count).fill(members ? 0 : 1);
      for (const [member, steps] of members ?? []) {
        values[member] = Math.max(1, 3 - steps);
      }
      return values;
    };
    renderer.setEmphasis({
      nodes: level(traced?.result.nodes, graph.nodes.length),
      links: level(traced?.result.links, graph.links.length),
    });
  };

  const upload = () => {
    renderer.setScene(built.scene satisfies Scene);
    uploadTrace();
    redraw();
  };

  const indexOf = (nodeId: string): number => {
    const index = built.scene.graph.indexById.get(nodeId);
    if (index === undefined) {
      throw new Error(`redstring: there is no node with id "${nodeId}"`);
    }
    return index;
  };

  const setTrace = (node: number | undefined) => {
    if (node === traced?.node) return;
    const { graph } = built.scene;
    traced =
      node === undefined
        ? undefined
        : {
            node,
            result: traceFrom(graph, node, traceDirection, traceDepth),
            since: performance.now(),
          };
    uploadTrace();
    redraw();
    options.onTraceChange?.(
      traced && {
        nodeId: graph.nodes[traced.node]!.id,
        nodeIds: [...traced.result.nodes.keys()].map(
          (index) => graph.nodes[index]!.id,
        ),
        linkIndices: [...traced.result.links.keys()],
      },
    );
  };

  const setHovered = (node: number | undefined) => {
    if (node === hovered) return;
    hovered = node;
    element.style.cursor = node === undefined ? 'grab' : 'pointer';
    options.onNodeHover?.(
      node === undefined ? undefined : built.scene.graph.nodes[node],
    );
  };

  const pointOf = (event: MouseEvent): Point => {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const nodeAt = (point: Point) =>
    built.picker.pick(toWorld(camera, size, point), PICK_SLACK / camera.zoom);

  // --- Pointer: drag to pan, pinch or wheel to zoom, click to trace ---

  const pointers = new Map<number, Point>();
  let travelled = 0;

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (pointers.size === 0) travelled = 0;
    pointers.set(event.pointerId, pointOf(event));
    element.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    const point = pointOf(event);
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      setHovered(nodeAt(point));
      return;
    }
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    const [dx, dy] = [point.x - previous.x, point.y - previous.y];
    pointers.set(event.pointerId, point);
    travelled += Math.hypot(dx, dy);
    if (travelled < DRAG_THRESHOLD) return;
    if (!other) {
      moveCamera(pan(camera, dx, dy));
      return;
    }
    const spread = (from: Point) =>
      Math.max(1, Math.hypot(from.x - other.x, from.y - other.y));
    const middle = { x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 };
    moveCamera(
      zoomAt(
        pan(camera, dx / 2, dy / 2),
        size,
        middle,
        spread(point) / spread(previous),
      ),
    );
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    if (pointers.size > 0 || travelled >= DRAG_THRESHOLD) return;
    const point = pointOf(event);
    const node = nodeAt(point);
    ripple = {
      position: toWorld(camera, size, point),
      since: performance.now(),
    };
    requestDraw();
    if (traceOnClick) setTrace(node === traced?.node ? undefined : node);
    if (node !== undefined) {
      options.onNodeClick?.(built.scene.graph.nodes[node]!);
    }
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    // Some mice report lines or pages instead of pixels.
    const unit = [1, 16, size.height][event.deltaMode] ?? 1;
    const factor = Math.exp(
      -event.deltaY * unit * (event.ctrlKey ? 0.01 : 0.0015),
    );
    moveCamera(zoomAt(camera, size, pointOf(event), factor));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const center = { x: size.width / 2, y: size.height / 2 };
    const actions: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => moveCamera(pan(camera, 60, 0)),
      ArrowRight: () => moveCamera(pan(camera, -60, 0)),
      ArrowUp: () => moveCamera(pan(camera, 0, 60)),
      ArrowDown: () => moveCamera(pan(camera, 0, -60)),
      '+': () => moveCamera(zoomAt(camera, size, center, 1.25)),
      '=': () => moveCamera(zoomAt(camera, size, center, 1.25)),
      '-': () => moveCamera(zoomAt(camera, size, center, 0.8)),
      '0': () => fit(),
      Escape: () => setTrace(undefined),
    };
    const action = actions[event.key];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  };

  element.style.cursor = 'grab';
  element.addEventListener('pointerdown', onPointerDown, { signal });
  element.addEventListener('pointermove', onPointerMove, { signal });
  element.addEventListener('pointerup', onPointerUp, { signal });
  element.addEventListener(
    'pointercancel',
    (event) => pointers.delete(event.pointerId),
    { signal },
  );
  element.addEventListener('pointerleave', () => setHovered(undefined), {
    signal,
  });
  element.addEventListener('wheel', onWheel, { signal, passive: false });
  element.addEventListener('keydown', onKeyDown, { signal });
  reducedMotion.addEventListener('change', requestDraw, { signal });

  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault(); // Without this, it is never restored.
      contextLost = true;
    },
    { signal },
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      contextLost = false;
      renderer = createRenderer(canvas);
      upload();
    },
    { signal },
  );

  // --- Size and visibility ---

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = element;
    const ratio = devicePixelRatio;
    size = { width, height };
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    redraw();
  };
  const resizeObserver = new ResizeObserver(() => {
    resize();
    // Resizing a canvas clears it, and observers run after this frame's
    // callbacks. Waiting for the next frame would show a blank one first.
    if (frameRequest !== undefined) cancelAnimationFrame(frameRequest);
    drawFrame(performance.now());
  });
  resizeObserver.observe(element);

  // A page can hold several graphs, and only those in sight should cost
  // anything. Browsers already pause animation frames in hidden tabs.
  const visibilityObserver = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)!.isIntersecting;
    if (onScreen) requestDraw();
  });
  visibilityObserver.observe(element);

  const fit = (nodeIds?: readonly string[]) => {
    fitWanted = nodeIds?.map(indexOf) ?? 'all';
    requestDraw();
  };

  upload();
  resize();

  return {
    element,
    setGraph: (graph) => {
      built = buildScene(indexGraph(graph));
      setTrace(undefined);
      setHovered(undefined);
      upload();
      fit();
    },
    setTheme: (changes) => {
      const next = { ...theme, ...changes };
      const { scene } = built;
      const styles = resolveStyles(
        scene.graph as IndexedGraph<NodeData, LinkData>,
        next,
        options,
      );
      theme = next;
      built = { ...built, scene: { ...scene, styles } };
      upload();
    },
    trace: (nodeId) =>
      setTrace(nodeId === undefined ? undefined : indexOf(nodeId)),
    fit,
    destroy: () => {
      listeners.abort();
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      if (frameRequest !== undefined) cancelAnimationFrame(frameRequest);
      renderer.dispose();
      element.remove();
    },
  };
};
