import { linksOf, type IndexedGraph } from './graph.ts';
import type {
  GraphLink,
  GraphNode,
  LinkStyle,
  NodeShape,
  NodeStyle,
  Theme,
} from './types.ts';

/** Red, green, blue and alpha, each from 0 to 1. */
export type Rgba = readonly [number, number, number, number];

export const defaultTheme: Theme = {
  background: '#0b0b0d',
  gridColor: '#ffffff12',
  labelColor: '#f4f1ee',
  labelBackground: '#0d0c0eee',
  labelBorder: '#ffffff3d',
  labelFont: '13px/1.4 system-ui, sans-serif',
  palette: [
    '#38bdf8',
    '#ffb02e',
    '#a98bff',
    '#34d399',
    '#f472b6',
    '#e7e5e4',
    '#ff5d6c',
    '#a3e635',
  ],
  linkColor: '#7d8593',
  flowColor: 'source',
  markerColor: '#ffffff',
  linkCurvature: 0.24,
  linkOpacity: 0.85,
  dimmedOpacity: 0.12,
  glow: 0.6,
};

/** @throws When `color` isn't hex or `transparent`. */
export const parseColor = (color: string): Rgba => {
  if (color === 'transparent') return [0, 0, 0, 0];
  const digits = /^#([\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.exec(color)?.[1];
  if (digits === undefined) {
    throw new Error(
      `redstring: "${color}" is not a #rgb, #rrggbb or #rrggbbaa color`,
    );
  }
  const long =
    digits.length === 3
      ? [...digits].map((digit) => digit + digit).join('')
      : digits;
  const channel = (index: number) =>
    Number.parseInt(long.slice(index * 2, index * 2 + 2) || 'ff', 16) / 255;
  return [channel(0), channel(1), channel(2), channel(3)];
};

export const shapeCodes: Readonly<Record<NodeShape, number>> = {
  circle: 0,
  square: 1,
  diamond: 2,
};

/** Styles flattened into the arrays the GPU reads. */
export type ResolvedStyles = {
  /** RGBA per node. */
  readonly nodeColors: Float32Array;
  readonly nodeRadii: Float32Array;
  readonly nodeShapes: Float32Array;
  /** RGBA per link. */
  readonly linkColors: Float32Array;
  /** RGBA per link, of the light moving along it. */
  readonly flowColors: Float32Array;
  readonly linkWidths: Float32Array;
};

export type StyleOptions<NodeData, LinkData> = {
  readonly nodeStyle?: (node: GraphNode<NodeData>) => Partial<NodeStyle>;
  readonly linkStyle?: (link: GraphLink<LinkData>) => Partial<LinkStyle>;
};

/** Hubs stand out, without the biggest ones covering their neighbors. */
const defaultRadius = (graph: IndexedGraph, node: number): number => {
  const degree =
    linksOf(graph.outgoing, node).length + linksOf(graph.incoming, node).length;
  return Math.min(32, 7.4 + 2.4 * Math.sqrt(degree));
};

export const resolveStyles = <NodeData, LinkData>(
  graph: IndexedGraph<NodeData, LinkData>,
  theme: Theme,
  { nodeStyle, linkStyle }: StyleOptions<NodeData, LinkData>,
): ResolvedStyles => {
  const kindColors = new Map<string | undefined, string>();
  const colorOfKind = (kind: string | undefined): string => {
    const known = kindColors.get(kind);
    if (known !== undefined) return known;
    const color =
      theme.palette[kindColors.size % Math.max(1, theme.palette.length)] ??
      theme.labelColor;
    kindColors.set(kind, color);
    return color;
  };

  const nodeColors = new Float32Array(graph.nodes.length * 4);
  const nodeRadii = new Float32Array(graph.nodes.length);
  const nodeShapes = new Float32Array(graph.nodes.length);
  graph.nodes.forEach((node, index) => {
    const style = {
      color: colorOfKind(node.kind),
      radius: defaultRadius(graph, index),
      shape: 'circle' as const,
      ...nodeStyle?.(node),
    };
    nodeColors.set(parseColor(style.color), index * 4);
    nodeRadii[index] = style.radius;
    nodeShapes[index] = shapeCodes[style.shape];
  });

  const linkColors = new Float32Array(graph.links.length * 4);
  const flowColors = new Float32Array(graph.links.length * 4);
  const linkWidths = new Float32Array(graph.links.length);
  graph.links.forEach((link, index) => {
    const style = linkStyle?.(link);
    const source = graph.sources[index]!;
    const resolve = (color: string) =>
      color === 'source'
        ? nodeColors.subarray(source * 4, source * 4 + 4)
        : parseColor(color);
    linkColors.set(resolve(style?.color ?? theme.linkColor), index * 4);
    flowColors.set(resolve(style?.flowColor ?? theme.flowColor), index * 4);
    linkWidths[index] = style?.width ?? 1.5;
  });

  return {
    nodeColors,
    nodeRadii,
    nodeShapes,
    linkColors,
    flowColors,
    linkWidths,
  };
};
