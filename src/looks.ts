import { layeredLayout, type Layout } from './layout.ts';
import type { Theme } from './types.ts';

/** Options that belong together. Spread one into `createGraphView`. */
export type Look = {
  readonly theme: Partial<Theme>;
  readonly layout: Layout;
};

const tidyBoard = layeredLayout({
  layerGap: 290,
  nodeGap: 84,
  columnGap: 215,
});

/** Nudges every node off the grid, by the same amount every time. */
const scatteredBoard: Layout = (graph) =>
  tidyBoard(graph).map((value, index) => {
    const reach = index % 2 === 0 ? 26 : 13;
    return value + Math.sin(index * 78.233 + 1) * reach;
  });

/** A detective's pinboard: paper cards on cork, joined by red string. */
export const detectiveBoard: Look = {
  layout: scatteredBoard,
  theme: {
    background: '#b98a5a',
    surface: 'cork',
    labelColor: '#2b2118',
    labelHalo: '#fbf6e9',
    labelFont: 'bold 12px "Courier New", Courier, monospace',
    labelStyle: 'card',
    cardColor: '#fbf6e9',
    nodeShape: 'pin',
    palette: ['#d7263d', '#1b6ca8', '#f2b705', '#2e8b57', '#f4f1ea', '#7a3e9d'],
    linkColor: '#c8102e',
    linkTexture: 'string',
    linkCurvature: 0,
    linkSag: 0.16,
    linkOpacity: 1,
    dimmedOpacity: 0.16,
    pulseColor: '#fff3d6',
    pulseRadius: 2,
    glow: 0,
  },
};
