/** A node as the consumer supplies it. `Data` is carried through untouched. */
export type GraphNode<Data = unknown> = {
  /** Unique within the graph. */
  readonly id: string;
  /** Its name, shown when the node is traced. Defaults to `id`. */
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

export type NodeShape = 'circle' | 'square' | 'diamond';

export type NodeStyle = {
  /** `#rgb`, `#rrggbb` or `#rrggbbaa`. */
  readonly color: string;
  /** Radius in world units. By default, it grows with the number of links. */
  readonly radius: number;
  readonly shape: NodeShape;
};

export type LinkStyle = {
  /** Defaults to the theme's `linkColor`. */
  readonly color?: string;
  /** Color of the light moving along it. Defaults to the theme's `flowColor`. */
  readonly flowColor?: string;
  /** Width in CSS pixels. Links get thinner when zoomed far out. */
  readonly width: number;
};

export type Theme = {
  /** Canvas color, or `transparent` to show the page behind it. */
  readonly background: string;
  /** Dots behind the graph. `transparent` leaves them out. */
  readonly gridColor: string;
  readonly labelColor: string;
  readonly labelBackground: string;
  readonly labelBorder: string;
  /** A CSS `font` value. */
  readonly labelFont: string;
  /** Colors handed out to node kinds, in order of first appearance. */
  readonly palette: readonly string[];
  /** Color of links, or `source` for the color of the node they leave. */
  readonly linkColor: string;
  /**
   * Color of the light that moves along links from source to target, or
   * `source` for the color of the node they leave.
   */
  readonly flowColor: string;
  /** Color of the marker around the traced node, and of the click's ripple. */
  readonly markerColor: string;
  /** Bend of a link as a fraction of its length. `0` draws straight links. */
  readonly linkCurvature: number;
  /**
   * Link opacity, from 0 to 1, when nothing is traced. Graphs with thousands
   * of links are drawn fainter than this, so that they don't fill in solid.
   */
  readonly linkOpacity: number;
  /** Opacity of whatever a trace leaves out. */
  readonly dimmedOpacity: number;
  /** Strength of the halo around nodes and moving light, from 0 to 1. */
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
