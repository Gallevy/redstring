import type { Camera, Size } from './camera.ts';
import type { Cards } from './cards.ts';
import type { IndexedGraph } from './graph.ts';
import {
  cardFragment,
  cardVertex,
  linkFragment,
  linkVertex,
  nodeFragment,
  nodeVertex,
  pulseFragment,
  pulseVertex,
  surfaceFragment,
  surfaceVertex,
} from './shaders.ts';
import { parseColor, type ResolvedStyles } from './style.ts';
import type { Theme } from './types.ts';

export type Scene = {
  readonly graph: IndexedGraph;
  readonly positions: Float32Array;
  readonly styles: ResolvedStyles;
  /** Only when the theme's labels are cards. */
  readonly cards: Cards | undefined;
};

/** Per item: 0 is dimmed, 1 is normal, 2 is traced. */
export type Emphasis = {
  readonly nodes: Float32Array;
  readonly links: Float32Array;
};

export type Frame = {
  readonly camera: Camera;
  readonly size: Size;
  readonly theme: Theme;
  /** Seconds, or `undefined` to leave the pulses out. */
  readonly time: number | undefined;
  /** Whether pulses are on traced links, which hang tighter than the rest. */
  readonly tracing: boolean;
};

export type Renderer = {
  readonly setScene: (scene: Scene) => void;
  readonly setEmphasis: (emphasis: Emphasis) => void;
  /** Chooses which links carry a pulse. */
  readonly setPulses: (scene: Scene, links: readonly number[]) => void;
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
const crowdingFade = (linkCount: number, isString: boolean): number =>
  isString
    ? Math.min(1, (400 / Math.max(1, linkCount)) ** 0.5)
    : Math.min(1, (3000 / Math.max(1, linkCount)) ** 0.4);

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

/** Copies `size` numbers for each index out of `values`. */
const gather = (
  values: Float32Array,
  indices: ArrayLike<number>,
  size: number,
  offset = 0,
  stride = size,
): Float32Array<ArrayBuffer> => {
  const result = new Float32Array(indices.length * size);
  for (let i = 0; i < indices.length; i++) {
    for (let part = 0; part < size; part++) {
      result[i * size + part] = values[indices[i]! * stride + offset + part]!;
    }
  }
  return result;
};

/** Traced links are pulled tight. Also in shaders.ts. */
const TRACED_SAG = 0.35;

/** Spreads phases evenly, whatever the number of pulses. */
const GOLDEN_RATIO = 0.618_033_988_75;

/** @throws When the browser can't provide WebGL2. */
export const createRenderer = (canvas: HTMLCanvasElement): Renderer => {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) throw new Error('redstring: this browser does not support WebGL2');

  const links = createLayer(gl, linkVertex, linkFragment, [
    { name: 'aSource', size: 2 },
    { name: 'aTarget', size: 2 },
    { name: 'aSourceColor', size: 4 },
    { name: 'aTargetColor', size: 4 },
    { name: 'aWidth', size: 1 },
    { name: 'aEmphasis', size: 1 },
  ]);
  const pulses = createLayer(gl, pulseVertex, pulseFragment, [
    { name: 'aSource', size: 2 },
    { name: 'aTarget', size: 2 },
    { name: 'aPhase', size: 1 },
  ]);
  const nodes = createLayer(gl, nodeVertex, nodeFragment, [
    { name: 'aPosition', size: 2 },
    { name: 'aColor', size: 4 },
    { name: 'aRadius', size: 1 },
    { name: 'aShape', size: 1 },
    { name: 'aEmphasis', size: 1 },
  ]);
  const cards = createLayer(gl, cardVertex, cardFragment, [
    { name: 'aPosition', size: 2 },
    { name: 'aSize', size: 2 },
    { name: 'aAngle', size: 1 },
    { name: 'aColor', size: 4 },
    { name: 'aEmphasis', size: 1 },
  ]);
  const surface = createLayer(gl, surfaceVertex, surfaceFragment, []);
  let counts = { nodes: 0, links: 0, pulses: 0, cards: 0 };

  return {
    setScene: ({ graph, positions, styles, cards: paper }) => {
      const every = Uint32Array.from(graph.links.keys());
      links.upload('aSource', gather(positions, graph.sources, 2));
      links.upload('aTarget', gather(positions, graph.targets, 2));
      links.upload('aSourceColor', gather(styles.linkColors, every, 4, 0, 8));
      links.upload('aTargetColor', gather(styles.linkColors, every, 4, 4, 8));
      links.upload('aWidth', Float32Array.from(styles.linkWidths));
      nodes.upload('aPosition', Float32Array.from(positions));
      nodes.upload('aColor', Float32Array.from(styles.nodeColors));
      nodes.upload('aRadius', Float32Array.from(styles.nodeRadii));
      nodes.upload('aShape', Float32Array.from(styles.nodeShapes));
      if (paper) {
        cards.upload('aPosition', Float32Array.from(positions));
        cards.upload('aSize', Float32Array.from(paper.sizes));
        cards.upload('aAngle', Float32Array.from(paper.angles));
        cards.upload('aColor', Float32Array.from(styles.nodeColors));
      }
      counts = {
        cards: paper ? graph.nodes.length : 0,
        nodes: graph.nodes.length,
        links: graph.links.length,
        pulses: 0,
      };
    },
    setEmphasis: (emphasis) => {
      nodes.upload('aEmphasis', Float32Array.from(emphasis.nodes));
      cards.upload('aEmphasis', Float32Array.from(emphasis.nodes));
      links.upload('aEmphasis', Float32Array.from(emphasis.links));
    },
    setPulses: ({ graph, positions }, indices) => {
      const ends = (nodesOfLinks: Uint32Array) =>
        indices.map((link) => nodesOfLinks[link]!);
      pulses.upload('aSource', gather(positions, ends(graph.sources), 2));
      pulses.upload('aTarget', gather(positions, ends(graph.targets), 2));
      pulses.upload(
        'aPhase',
        Float32Array.from(indices, (_, index) => (index * GOLDEN_RATIO) % 1),
      );
      counts = { ...counts, pulses: indices.length };
    },
    draw: ({ camera, size, theme, time, tracing }) => {
      const [red, green, blue, alpha] = parseColor(theme.background);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(red * alpha, green * alpha, blue * alpha, alpha);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const view = {
        uCenter: [camera.x, camera.y],
        uViewport: [size.width, size.height],
        uZoom: camera.zoom,
      };
      if (theme.surface === 'cork') {
        surface.draw({ ...view, uColor: parseColor(theme.background) }, 4, 1);
      }
      cards.draw(
        {
          ...view,
          uDimmed: theme.dimmedOpacity,
          uPaper: parseColor(theme.cardColor),
        },
        4,
        counts.cards,
      );
      const isString = theme.linkTexture === 'string';
      const segments = segmentsFor(counts.links);
      const drawLinks = (shadow: 0 | 1) =>
        links.draw(
          {
            ...view,
            uCurvature: theme.linkCurvature,
            uSag: theme.linkSag,
            uSegments: segments,
            uOpacity: theme.linkOpacity * crowdingFade(counts.links, isString),
            uDimmed: theme.dimmedOpacity,
            uString: isString ? 1 : 0,
            uShadow: shadow,
          },
          (segments + 1) * 2,
          counts.links,
        );
      if (isString) drawLinks(1);
      drawLinks(0);
      if (time !== undefined) {
        pulses.draw(
          {
            ...view,
            uCurvature: theme.linkCurvature,
            uSag: theme.linkSag * (tracing ? TRACED_SAG : 1),
            uTime: time,
            uRadius: theme.pulseRadius,
            uColor: parseColor(theme.pulseColor),
          },
          4,
          counts.pulses,
        );
      }
      nodes.draw(
        { ...view, uDimmed: theme.dimmedOpacity, uGlow: theme.glow },
        4,
        counts.nodes,
      );
    },
    dispose: () => {
      links.dispose();
      pulses.dispose();
      nodes.dispose();
      cards.dispose();
      surface.dispose();
    },
  };
};
