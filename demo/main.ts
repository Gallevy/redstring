import { createGraphView, type NodeShape } from '../src/index.ts';
import { bookshop, generateGraph } from './graphs.ts';

const shapes: Readonly<Record<string, NodeShape>> = {
  endpoint: 'diamond',
  table: 'square',
};
const byId = <Element extends HTMLElement>(id: string) =>
  document.getElementById(id) as Element;

const status = byId('status');
const view = createGraphView(byId('graph'), {
  graph: bookshop,
  nodeStyle: (node) => ({ shape: shapes[node.kind ?? ''] ?? 'circle' }),
  onTraceChange: (trace) => {
    status.textContent = trace
      ? `${trace.nodeId} touches ${trace.nodeIds.length - 1} others`
      : 'Click a node to trace it';
  },
});
status.textContent = 'Click a node to trace it';

byId<HTMLSelectElement>('size').addEventListener('change', (event) => {
  const { value } = event.currentTarget as HTMLSelectElement;
  view.setGraph(value === 'shop' ? bookshop : generateGraph(Number(value)));
});
byId('fit').addEventListener('click', () => view.fit());
