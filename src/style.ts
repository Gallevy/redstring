import type { IndexedGraph } from './graph.ts';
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
  background: '#0d1117',
  surface: 'plain',
  labelColor: '#e6edf3',
  labelHalo: '#0d1117',
  labelFont: '12px system-ui, sans-serif',
  labelStyle: 'text',
  cardColor: '#fbf6e9',
  nodeShape: 'circle',
  palette: [
    '#2dd4a7',
    '#8b7cf6',
    '#f5a524',
    '#38bdf8',
    '#f472b6',
    '#a3e635',
    '#fb7185',
    '#94a3b8',
  ],
  pulseColor: '#ff4d4f',
  pulseRadius: 3,
  linkCurvature: 0.16,
  linkSag: 0,
  linkTexture: 'line',
  linkColor: undefined,
  linkOpacity: 0.35,
  dimmedOpacity: 0.08,
  glow: 0.5,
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
  pin: 3,
};

/** Styles flattened into the arrays the GPU reads. */
export type ResolvedStyles = {
  /** RGBA per node. */
  readonly nodeColors: Float32Array;
  readonly nodeRadii: Float32Array;
  readonly nodeShapes: Float32Array;
  /** RGBA at the source, then RGBA at the target, per link. */
  readonly linkColors: Float32Array;
  readonly linkWidths: Float32Array;
};

export type StyleOptions<NodeData, LinkData> = {
  readonly nodeStyle?: (node: GraphNode<NodeData>) => Partial<NodeStyle>;
  readonly linkStyle?: (link: GraphLink<LinkData>) => Partial<LinkStyle>;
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
      radius: 7,
      shape: theme.nodeShape,
      ...nodeStyle?.(node),
    };
    nodeColors.set(parseColor(style.color), index * 4);
    nodeRadii[index] = style.radius;
    nodeShapes[index] = shapeCodes[style.shape];
  });

  const linkColors = new Float32Array(graph.links.length * 8);
  const linkWidths = new Float32Array(graph.links.length);
  graph.links.forEach((link, index) => {
    const style = linkStyle?.(link);
    const nodeColor = (node: number) =>
      nodeColors.subarray(node * 4, node * 4 + 4);
    const color = style?.color ?? theme.linkColor;
    const own = color === undefined ? undefined : parseColor(color);
    linkColors.set(own ?? nodeColor(graph.sources[index]!), index * 8);
    linkColors.set(own ?? nodeColor(graph.targets[index]!), index * 8 + 4);
    linkWidths[index] = style?.width ?? 1.5;
  });

  return { nodeColors, nodeRadii, nodeShapes, linkColors, linkWidths };
};
