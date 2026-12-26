# redstring

A WebGL viewer for dependency graphs. You bring the nodes and links; redstring draws them, animates what flows between them, and lights up everything a node touches when you click it.

![A bookshop graph with one node traced: its path is lit and the rest is dimmed](docs/demo.png)

- **Agnostic.** It takes plain data and a DOM element. It doesn't know where the graph came from, and it works with any framework or none.
- **Fast.** Everything is drawn on the GPU in three draw calls. See [Large graphs](#large-graphs).
- **Small.** No runtime dependencies.

> redstring is in early development. Until 1.0, minor releases can change the API.

## Quick start

```bash
npm install redstring
```

The first release is not on npm yet. Until it is, clone the repository and run `pnpm dev` to try it.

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
| Trace a node | Click it | |
| Clear the trace | Click it again, or click empty space | <kbd>Esc</kbd> |
| Pan | Drag | Arrow keys |
| Zoom | Wheel or pinch | <kbd>+</kbd> <kbd>-</kbd> |
| Fit everything | | <kbd>0</kbd> |

The view also has methods for the same things:

```ts
view.trace('POST /order'); // view.trace(undefined) clears it
view.fit(['checkout', 'orders']); // view.fit() shows everything
view.setGraph(nextGraph);
view.setTheme({ background: '#ffffff', labelColor: '#1f2328', labelHalo: '#ffffff' });
view.destroy();
```

## Options

| Option | Default | |
| --- | --- | --- |
| `graph` | required | `{ nodes, links }` |
| `layout` | see [Layout](#layout) | Places the nodes |
| `theme` | `defaultTheme` | Any part of it: background, palette, curvature, opacity, glow, pulses, labels |
| `nodeStyle` | by `kind` | `(node) => ({ color, radius, shape })`, any of them. Shapes are `circle`, `square`, `diamond` and `pin` |
| `linkStyle` | blends its two nodes | `(link) => ({ color, width })`, any of them |
| `traceDirection` | `'both'` | `'downstream'`, `'upstream'` or `'both'` |
| `traceOnClick` | `true` | |
| `animate` | on, unless the system asks for reduced motion | Moves pulses along the links |
| `maxPulses` | `400` | While tracing, pulses stay on the traced links |
| `ariaLabel` | `'Dependency graph'` | |
| `onNodeClick`, `onNodeHover`, `onTraceChange` | | Callbacks |

Colors are `#rgb`, `#rrggbb` or `#rrggbbaa`. Put anything you want back in a callback on a node's or link's `data`.

## Looks

A look is a theme and a layout that belong together. `detectiveBoard` pins the graph to a corkboard, with a paper card per node and red string between them:

![The same graph as paper cards pinned to a corkboard, joined by red string](docs/detective-board.jpg)

```ts
import { createGraphView, detectiveBoard } from 'redstring';

createGraphView(container, { graph, ...detectiveBoard });
```

Each part of it is a theme setting of its own (`surface`, `labelStyle`, `nodeShape`, `linkTexture`, `linkSag`, `linkColor`), so you can take only the string, or only the cards. It costs more to draw: the 100,000-node graph below runs at about half the speed.

## Layout

If every node has an `x` and a `y`, those are used as they are. Otherwise `layeredLayout()` arranges the graph left to right, dependents before what they depend on.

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
| 20,000 | 48,000 | 240 (capped there) | 0.2 s |
| 100,000 | 240,000 | about 60 | 1.3 s |

- About half of the loading time is the layout. Computing positions ahead of time and putting them on the nodes skips it.
- Nothing is drawn while the view is off screen, or when nothing moves and `animate` is `false`.
- At this size a whole graph is a texture more than a diagram. Showing the part that answers a question usually says more.

## Browser support

Any browser with WebGL2. Without it, `createGraphView` throws.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). `pnpm dev` opens the demo.

## License

[MIT](LICENSE.md)
