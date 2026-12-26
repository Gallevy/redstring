# redstring

An open source, framework-agnostic WebGL viewer for dependency graphs. The consumer supplies the graph; redstring only draws it.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first. It has the commands, the structure and the code style, and applies to you too.

## Rules that are easy to break

- **Stay agnostic.** No graph extraction, servers, MCP, framework bindings or host integrations, and no vocabulary from a particular codebase or company anywhere, including commits, issues and pull requests. Sample data is invented.
- **pnpm only.** Never npm or yarn.
- **Never publish or push to `main`.** Releases come from the Version Packages pull request.
- **No runtime dependencies** without an issue that agrees on it.

## Checking your work

1. `pnpm run typecheck`, `pnpm run lint:ci`, `pnpm run format:ci`
2. `pnpm run test:ci`
3. `pnpm run build:ci`, which also checks the package's exports
4. For anything that changes pixels or motion, look at it: use the `visual-check` skill. The browser tests check a few pixels, not whether it looks good.

## Things to know

- The light moving along a link is part of the link's own shader, in `src/shaders.ts`. That is why every link can have one at no extra draw call.
- Emphasis is a number per node and link: 0 dimmed, 1 normal, 2 traced, and 3 for the picked node.
- There is no text until a node is picked. That is a design decision, not something missing.
- Positions are world units; link widths, moving light and drag thresholds are CSS pixels, and the first two shrink a little when zoomed out.
- The renderer is rebuilt from the current scene when the browser drops the WebGL context, so keep no state in it that the view can't upload again.

## Hooks and skills

`.claude/settings.json` runs two hooks: one blocks commands that lose work or bypass pnpm and the release process, the other formats and lints each file you edit. Skills are in `.claude/skills`.
