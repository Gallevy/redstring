import {
  createGraphView,
  detectiveBoard,
  type GraphViewOptions,
  type NodeShape,
} from '../src/index.ts';
import { bookshop, generateGraph } from './graphs.ts';

const shapes: Readonly<Record<string, NodeShape>> = {
  endpoint: 'diamond',
  table: 'square',
};
const looks: Readonly<Record<string, Partial<GraphViewOptions>>> = {
  network: {
    nodeStyle: (node) => ({ shape: shapes[node.kind ?? ''] ?? 'circle' }),
  },
  board: detectiveBoard,
};
const byId = <Element extends HTMLElement>(id: string) =>
  document.getElementById(id) as Element;

const status = byId('status');
const size = byId<HTMLSelectElement>('size');
const look = byId<HTMLSelectElement>('look');

const selectedGraph = () =>
  size.value === 'shop' ? bookshop : generateGraph(Number(size.value));

const show = () => {
  status.textContent = 'Click a node to trace it';
  return createGraphView(byId('graph'), {
    graph: selectedGraph(),
    ...looks[look.value],
    onTraceChange: (trace) => {
      status.textContent = trace
        ? `${trace.nodeId} touches ${trace.nodeIds.length - 1} others`
        : 'Click a node to trace it';
    },
  });
};

let view = show();
size.addEventListener('change', () => view.setGraph(selectedGraph()));
look.addEventListener('change', () => {
  view.destroy();
  view = show();
});
byId('fit').addEventListener('click', () => view.fit());
