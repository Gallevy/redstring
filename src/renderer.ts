import type { Camera, Point, Size } from './camera.ts';
import type { IndexedGraph } from './graph.ts';
import {
  gridFragment,
  gridVertex,
  linkFragment,
  linkVertex,
  markerFragment,
  markerVertex,
  nodeFragment,
  nodeVertex,
} from './shaders.ts';
import { parseColor, type ResolvedStyles } from './style.ts';
import type { Theme } from './types.ts';

export type Scene = {
  readonly graph: IndexedGraph;
  readonly positions: Float32Array;
  readonly styles: ResolvedStyles;
};

/**
 * Per item: 0 is dimmed, 1 is normal, 2 is traced. For nodes, 3 is the one that
 * was picked.
 */
export type Emphasis = {
  readonly nodes: Float32Array;
  readonly links: Float32Array;
};

export type Marker = {
  readonly position: Point;
  /** Seconds since the click. */
  readonly age: number;
};

export type Frame = {
  readonly camera: Camera;
  readonly size: Size;
  readonly theme: Theme;
  /** Seconds. Everything that moves stands still while this does. */
  readonly time: number;
  /** Goes around the picked node, whose radius is in world units. */
  readonly marker: (Marker & { readonly radius: number }) | undefined;
  /** Where a click landed. */
  readonly ripple: Marker | undefined;
};

export type Renderer = {
  readonly setScene: (scene: Scene) => void;
  readonly setEmphasis: (emphasis: Emphasis) => void;
  readonly draw: (frame: Frame) => void;
  readonly dispose: () => void;
};

type AttributeSpec = { readonly name: string; readonly size: number };

/** Fewer segments for bigger graphs, where single curves can't be made out. */
const segmentsFor = (linkCount: number): number => {
  if (linkCount > 100_000) return 4;
  if (linkCount > 20_000) return 8;
  return 24;
};

/** Overlapping links add up, so the more there are, the fainter each one is. */
const crowdingFade = (linkCount: number): number =>
  Math.min(1, (260 / Math.max(1, linkCount)) ** 0.33);

const compile = (
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram => {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    // Only flags it: the program keeps it alive for as long as needed.
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  // A lost context fails every call. The view rebuilds once it is restored.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = (gl.getAttachedShaders(program) ?? [])
      .map((shader) => gl.getShaderInfoLog(shader))
      .join('\n');
    throw new Error(
      `redstring: shader failed: ${gl.getProgramInfoLog(program)}\n${logs}`,
    );
  }
  return program;
};

/** A program drawing one instance per item, with one buffer per attribute. */
const createLayer = (
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
  attributes: readonly AttributeSpec[],
) => {
  const program = compile(gl, vertexSource, fragmentSource);
  const vertexArray = gl.createVertexArray();
  const buffers = new Map<string, WebGLBuffer>();
  const uniforms = new Map<string, WebGLUniformLocation | null>();

  gl.bindVertexArray(vertexArray);
  for (const { name, size } of attributes) {
    const buffer = gl.createBuffer();
    const location = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (location >= 0) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(location, 1);
    }
    buffers.set(name, buffer);
  }

  return {
    upload: (name: string, data: Float32Array<ArrayBuffer>) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.get(name)!);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    },
    draw: (
      values: Readonly<Record<string, number | readonly number[]>>,
      vertices: number,
      instances: number,
    ) => {
      if (instances === 0) return;
      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      for (const [name, value] of Object.entries(values)) {
        if (!uniforms.has(name)) {
          uniforms.set(name, gl.getUniformLocation(program, name));
        }
        const location = uniforms.get(name)!;
        if (typeof value === 'number') gl.uniform1f(location, value);
        else if (value.length === 2) gl.uniform2fv(location, value);
        else gl.uniform4fv(location, value);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, vertices, instances);
    },
    dispose: () => {
      gl.deleteProgram(program);
      gl.deleteVertexArray(vertexArray);
      for (const buffer of buffers.values()) gl.deleteBuffer(buffer);
    },
  };
};

/** Copies the position of each given node. */
const positionsOf = (
  positions: Float32Array,
  nodes: Uint32Array,
): Float32Array<ArrayBuffer> => {
  const result = new Float32Array(nodes.length * 2);
  nodes.forEach((node, index) => {
    result[index * 2] = positions[node * 2]!;
    result[index * 2 + 1] = positions[node * 2 + 1]!;
  });
  return result;
};

/** Spreads phases evenly, whatever the number of links. */
const GOLDEN_RATIO = 0.618_033_988_75;

/** @throws When the browser can't provide WebGL2. */
export const createRenderer = (canvas: HTMLCanvasElement): Renderer => {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) throw new Error('redstring: this browser does not support WebGL2');

  const grid = createLayer(gl, gridVertex, gridFragment, []);
  const marker = createLayer(gl, markerVertex, markerFragment, []);
  const links = createLayer(gl, linkVertex, linkFragment, [
    { name: 'aSource', size: 2 },
    { name: 'aTarget', size: 2 },
    { name: 'aColor', size: 4 },
    { name: 'aFlowColor', size: 4 },
    { name: 'aWidth', size: 1 },
    { name: 'aPhase', size: 1 },
    { name: 'aEmphasis', size: 1 },
  ]);
  const nodes = createLayer(gl, nodeVertex, nodeFragment, [
    { name: 'aPosition', size: 2 },
    { name: 'aColor', size: 4 },
    { name: 'aRadius', size: 1 },
    { name: 'aShape', size: 1 },
    { name: 'aEmphasis', size: 1 },
  ]);
  let counts = { nodes: 0, links: 0 };

  return {
    setScene: ({ graph, positions, styles }) => {
      links.upload('aSource', positionsOf(positions, graph.sources));
      links.upload('aTarget', positionsOf(positions, graph.targets));
      links.upload('aColor', Float32Array.from(styles.linkColors));
      links.upload('aFlowColor', Float32Array.from(styles.flowColors));
      links.upload('aWidth', Float32Array.from(styles.linkWidths));
      links.upload(
        'aPhase',
        Float32Array.from(graph.links, (_, link) => (link * GOLDEN_RATIO) % 1),
      );
      nodes.upload('aPosition', Float32Array.from(positions));
      nodes.upload('aColor', Float32Array.from(styles.nodeColors));
      nodes.upload('aRadius', Float32Array.from(styles.nodeRadii));
      nodes.upload('aShape', Float32Array.from(styles.nodeShapes));
      counts = { nodes: graph.nodes.length, links: graph.links.length };
    },
    setEmphasis: (emphasis) => {
      nodes.upload('aEmphasis', Float32Array.from(emphasis.nodes));
      links.upload('aEmphasis', Float32Array.from(emphasis.links));
    },
    draw: ({ camera, size, theme, time, marker: picked, ripple }) => {
      const background = parseColor(theme.background);
      const [red, green, blue, alpha] = background;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(red * alpha, green * alpha, blue * alpha, alpha);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const view = {
        uCenter: [camera.x, camera.y],
        uViewport: [size.width, size.height],
        uZoom: camera.zoom,
        uTime: time,
        uGlow: theme.glow,
      };
      grid.draw({ ...view, uColor: parseColor(theme.gridColor) }, 4, 1);
      const segments = segmentsFor(counts.links);
      links.draw(
        {
          ...view,
          uCurvature: theme.linkCurvature,
          uSegments: segments,
          uOpacity: theme.linkOpacity * crowdingFade(counts.links),
          uDimmed: theme.dimmedOpacity,
          uBackground: background,
        },
        (segments + 1) * 2,
        counts.links,
      );
      nodes.draw(
        { ...view, uDimmed: theme.dimmedOpacity, uBackground: background },
        4,
        counts.nodes,
      );
      const mark = (
        { position, age }: Marker,
        radius: number,
        isRipple: 0 | 1,
      ) =>
        marker.draw(
          {
            ...view,
            uColor: parseColor(theme.markerColor),
            uPosition: [position.x, position.y],
            uRadius: radius,
            uAge: age,
            uRipple: isRipple,
          },
          4,
          1,
        );
      if (picked)
        mark(picked, Math.max(picked.radius * camera.zoom * 1.2, 7), 0);
      if (ripple) mark(ripple, 13, 1);
    },
    dispose: () => {
      for (const layer of [grid, links, nodes, marker]) layer.dispose();
    },
  };
};
