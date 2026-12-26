import {
  createGraphView,
  defaultTheme,
  layeredLayout,
  networkLayout,
  type Graph,
  type GraphView,
} from '../src/index.ts';
import { bookshop, generateGraph } from './graphs.ts';

const byId = <Element extends HTMLElement>(id: string) =>
  document.getElementById(id) as Element;
const size = byId<HTMLSelectElement>('size');
const layout = byId<HTMLSelectElement>('layout');

const chosenGraph = (): Graph =>
  size.value === 'shop' ? bookshop : generateGraph(Number(size.value));

const show = (): GraphView =>
  createGraphView(byId('graph'), {
    graph: chosenGraph(),
    layout: layout.value === 'layered' ? layeredLayout() : networkLayout(),
  });

let view = show();
size.addEventListener('change', () => view.setGraph(chosenGraph()));
layout.addEventListener('change', () => {
  view.destroy();
  view = show();
});
byId('fit').addEventListener('click', () => view.fit());
for (const part of ['linkColor', 'flowColor'] as const) {
  const select = byId<HTMLSelectElement>(part);
  select.value = defaultTheme[part];
  select.addEventListener('change', () =>
    view.setTheme({ [part]: select.value }),
  );
}
