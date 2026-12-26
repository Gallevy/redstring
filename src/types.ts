/** A node as the consumer supplies it. `Data` is carried through untouched. */
export type GraphNode<Data = unknown> = {
  /** Unique within the graph. */
  readonly id: string;
  /** Text drawn next to the node. Defaults to `id`. */
  readonly label?: string;
  /** Free-form category. Nodes of one kind share a default color. */
  readonly kind?: string;
  /** Precomputed position, in world units. Used when every node has one. */
  readonly x?: number;
  readonly y?: number;
  /** Anything the consumer wants back in callbacks. */
  readonly data?: Data;
};

/** A directed link: `source` depends on, calls or uses `target`. */
export type GraphLink<Data = unknown> = {
  readonly source: string;
  readonly target: string;
  readonly kind?: string;
  readonly data?: Data;
};

export type Graph<NodeData = unknown, LinkData = unknown> = {
  readonly nodes: readonly GraphNode<NodeData>[];
  readonly links: readonly GraphLink<LinkData>[];
};

export type NodeShape = 'circle' | 'square' | 'diamond' | 'pin';

export type NodeStyle = {
  /** `#rgb`, `#rrggbb` or `#rrggbbaa`. */
  readonly color: string;
  /** Radius in world units. */
  readonly radius: number;
  readonly shape: NodeShape;
};

export type LinkStyle = {
  /** One color for the whole link. By default it blends between its nodes. */
  readonly color?: string;
  /** Width in CSS pixels. */
  readonly width: number;
};

export type Theme = {
  /** Canvas color, or `transparent` to show the page behind it. */
  readonly background: string;
  /** `cork` grains the background color like a pinboard. */
  readonly surface: 'plain' | 'cork';
  readonly labelColor: string;
  /** Drawn behind label text so it stays readable over links. */
  readonly labelHalo: string;
  readonly labelFont: string;
  /**
   * `text` puts labels next to nodes where they fit. `card` hangs a paper card
   * with the kind and the label from every node.
   */
  readonly labelStyle: 'text' | 'card';
  readonly cardColor: string;
  /** Shape of nodes that `nodeStyle` gives none. */
  readonly nodeShape: NodeShape;
  /** Colors handed out to node kinds, in order of first appearance. */
  readonly palette: readonly string[];
  readonly pulseColor: string;
  /** Pulse radius in CSS pixels. */
  readonly pulseRadius: number;
  /** Bend of a link as a fraction of its length. `0` draws straight links. */
  readonly linkCurvature: number;
  /** How far links hang down, as a fraction of their length. */
  readonly linkSag: number;
  /** `string` draws links as twisted thread that casts a shadow. */
  readonly linkTexture: 'line' | 'string';
  /** Color of links that `linkStyle` gives none. By default they blend. */
  readonly linkColor: string | undefined;
  /**
   * Link opacity, from 0 to 1, when nothing is traced. Graphs with thousands
   * of links are drawn fainter than this, so that they don't fill in solid.
   */
  readonly linkOpacity: number;
  /** Opacity of whatever a trace leaves out. */
  readonly dimmedOpacity: number;
  /** Strength of the halo around nodes, from 0 to 1. */
  readonly glow: number;
};

/**
 * `downstream` follows links from source to target, `upstream` follows them
 * backwards, and `both` is the union of the two.
 */
export type TraceDirection = 'downstream' | 'upstream' | 'both';

export type Trace = {
  readonly nodeId: string;
  /** Every node reached, including the traced one. */
  readonly nodeIds: readonly string[];
  /** Positions in the supplied `links` array of every link travelled. */
  readonly linkIndices: readonly number[];
};
