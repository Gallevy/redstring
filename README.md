# redstring

A WebGL viewer for dependency graphs. You bring the nodes and links; redstring draws them, shows which way everything flows, and lights up what a node touches when you click it.

![A network of 60 nodes in six colors, joined by gray links with colored light running along them](docs/demo.jpg)

- **Agnostic.** It takes plain data and a DOM element. It doesn't know where the graph came from, and it works with any framework or none.
- **Fast.** Everything is drawn on the GPU in a handful of draw calls. See [Large graphs](#large-graphs).
- **Small.** No runtime dependencies.

> redstring is in early development. Until 1.0, minor releases can change the API.

## Quick start

```bash
npm install redstring@beta
```

redstring is in beta: expect breaking changes between versions. The [changelog](https://github.com/Gallevy/redstring/blob/main/CHANGELOG.md) lists them. To try it without installing, clone the repository and run `pnpm dev`.

```ts
import { createGraphView } from 'redstring';

const view = createGraphView(document.querySelector('#graph')!, {
  graph: {
    nodes: [
      { id: 'checkout', kind: 'page' },
      { id: 'POST /order', kind: 'endpoint' },
      { id: 'orders', kind: 'table' },
    ],
    links: [
      { source: 'checkout', target: 'POST /order' },
      { source: 'POST /order', target: 'orders' },
    ],
  },
});
```

The view fills its container, so give that a height.

A link points from whatever depends on something to what it depends on. The graph is checked up front: a duplicate id, or a link to a node that isn't there, throws an error that names it.

## Using it

| Action | Pointer | Keyboard |
| --- | --- | --- |
| Trace a node, which also names it | Click it | |
| Clear the trace | Click it again, or click empty space | <kbd>Esc</kbd> |
| Pan | Drag | Arrow keys |
| Zoom | Wheel or pinch | <kbd>+</kbd> <kbd>-</kbd> |
| Fit everything | | <kbd>0</kbd> |

![One node is picked: a ring marks it, a label names it, what it touches is lit and the rest is dimmed](docs/trace.jpg)

The view also has methods for the same things:

```ts
view.trace('POST /order'); // view.trace(undefined) clears it
view.fit(['checkout', 'orders']); // view.fit() shows everything
view.setGraph(nextGraph);
view.setTheme({ linkColor: '#ff2d3f', flowColor: '#6fe3ff' });
view.destroy();
```

## Options

| Option | Default | |
| --- | --- | --- |
| `graph` | required | `{ nodes, links }` |
| `layout` | see [Layout](#layout) | Places the nodes |
| `theme` | `defaultTheme` | Any part of it. See [Colors](#colors) |
| `nodeStyle` | color by `kind`, size by number of links | `(node) => ({ color, radius, shape })`, any of them. Shapes are `circle`, `square` and `diamond` |
| `linkStyle` | from the theme | `(link) => ({ color, flowColor, width })`, any of them |
| `traceDirection` | `'both'` | `'downstream'`, `'upstream'` or `'both'` |
| `traceDepth` | `2` | How many steps a trace goes. `Infinity` follows every link, which in a well connected graph reaches nearly everything |
| `traceOnClick` | `true` | |
| `animate` | on, unless the system asks for reduced motion | Moves light along the links, from source to target. Without motion, it stands still and still points the way |
| `ariaLabel` | `'Dependency graph'` | |
| `onNodeClick`, `onNodeHover`, `onTraceChange` | | Callbacks |

Put anything you want back in a callback on a node's or link's `data`.

## Colors

By default each kind of node gets its own color, links are gray, and the light moving along a link has the color of the node it comes from. The theme changes any of it:

```ts
createGraphView(container, {
  graph,
  theme: {
    palette: ['#38bdf8', '#ffb02e', '#a98bff'], // one per kind, in order
    linkColor: '#ff2d3f', // or 'source', for the color of the node it leaves
    flowColor: 'source',
  },
});
```

Colors are `#rgb`, `#rrggbb` or `#rrggbbaa`. For a light page, also set `background`, `gridColor`, `markerColor`, `labelColor`, `labelBackground` and `labelBorder`.

## Layout

If every node has an `x` and a `y`, those are used as they are. Otherwise `networkLayout()` pulls linked nodes together and pushes the rest apart, so that groups and hubs show. For a graph that mostly runs one way, `layeredLayout()` arranges it left to right, dependents before what they depend on.

A layout is a function from the graph to a flat array of coordinates, so any other one can be plugged in:

```ts
import { createGraphView, layeredLayout, type Layout } from 'redstring';

const circle: Layout = ({ nodes }) =>
  Float32Array.from(nodes.flatMap((_, index) => {
    const angle = (index / nodes.length) * 2 * Math.PI;
    return [Math.cos(angle) * 300, Math.sin(angle) * 300];
  }));

createGraphView(container, { graph, layout: circle });
createGraphView(container, { graph, layout: layeredLayout({ layerGap: 400 }) });
```

## Large graphs

Measured with the demo on a GeForce GTX 1080 Ti at 2400 × 1440 pixels:

| Nodes | Links | Frames per second | Time to load |
| --- | --- | --- | --- |
| 2,000 | 3,500 | 240 (capped there) | 0.5 s |
| 20,000 | 36,000 | 240 (capped there) | 1.4 s |
| 100,000 | 181,000 | about 85 | 3.6 s |

- Most of the loading time is the layout, and the page waits for it. Computing positions ahead of time and putting them on the nodes skips it, and `layeredLayout()` is faster than `networkLayout()`.
- Nothing is drawn while the view is off screen, or when nothing moves and `animate` is `false`.
- At this size a whole graph is a texture more than a diagram. Showing the part that answers a question usually says more.

## Browser support

Any browser with WebGL2. Without it, `createGraphView` throws.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). `pnpm dev` opens the demo.

## License

[MIT](LICENSE.md)
