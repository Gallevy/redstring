# Contributing

Thanks for helping with redstring. This page covers how to work on it and how changes get released.

## Getting started

You need the Node.js version in `.nvmrc`, [pnpm](https://pnpm.io), and Google Chrome, which the browser tests run in.

```bash
pnpm install
pnpm dev                # the demo, reloading as you edit

pnpm run typecheck
pnpm run lint
pnpm run format         # writes in place
pnpm run test:unit      # logic, in Node.js
pnpm run test:browser   # drawing and interaction, in Chrome
pnpm run build
```

Every pull request runs all of these in CI.

## What belongs here

redstring draws a graph that someone else supplies. That boundary keeps it useful to everyone, so these stay out:

- Finding or extracting graphs: parsers, scanners, file formats of other tools.
- Servers, protocols, and integrations with particular hosts or apps. Those are separate packages that depend on this one.
- Framework bindings, for the same reason.
- Vocabulary from any one codebase. Nodes have a free-form `kind`; redstring never gives one a meaning.

Use invented data in examples, tests and issues, never a graph of a private codebase.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/view.ts` | The public view: input, camera, lifecycle |
| `src/renderer.ts`, `src/shaders.ts` | WebGL2. The only files that know about the GPU |
| `src/label.ts` | The name of the picked node, as an element over the canvas |
| `src/graph.ts`, `src/trace.ts`, `src/layout.ts`, `src/network.ts`, `src/style.ts`, `src/camera.ts`, `src/picking.ts` | Pure logic, tested without a browser |
| `demo/` | The page behind `pnpm dev`, with sample graphs |
| `tests/unit`, `tests/browser` | Tests |

## Code

- TypeScript in strict mode, without `any`.
- Functions and closures rather than classes, and immutable data at module boundaries. Hot loops may mutate what they own.
- No runtime dependencies without discussing it in an issue first.
- Comments explain why. Public types carry JSDoc, because that is what people see in their editor.
- A bug fix comes with a test that fails without it. For visual changes, add before and after screenshots to the pull request.

## Describing your change

redstring is released with [Changesets](https://changesets.dev). If users would notice your change, add one:

```bash
pnpm changeset
```

- **Pick the bump from the user's side.** `patch` for a fix, `minor` for something new, `major` for anything that breaks existing code. Before 1.0, breaking changes are `minor`.
- **Write the summary for someone upgrading.** It becomes the changelog entry. "Links to the same node are drawn as a loop" is useful; "refactor curve shader" is not.

Docs, CI, refactors and tests need no changeset. A bot comments on each pull request saying whether it has one, and never blocks it.

Pull requests are squashed, and the title becomes the commit message, so write it as a [conventional commit](https://www.conventionalcommits.org): `fix(label): stay inside the view on small screens`.

## How releases happen

1. Merging a pull request with a changeset opens or updates a **Version Packages** pull request, with the new version and changelog.
2. Merging that one publishes to npm with provenance, tags the commit and creates a GitHub Release.

Apart from the placeholder in the setup below, nobody publishes by hand.

### The beta

`main` is in Changesets pre-release mode, on the `beta` tag. You add changesets as usual, but versions come out as `0.1.0-beta.0`, `0.1.0-beta.1` and so on.

While npm only has betas, they are published as `latest`, so `npm install redstring` gets the newest one. After the first stable version, betas go to the `beta` tag instead.

To release the stable version, run `pnpm changeset pre exit` in a pull request of its own.

### Setting up releases

For maintainers, once per repository. Until step 2 is done, the release workflow skips itself.

1. Install a GitHub App on the repository with read and write access to contents and pull requests. Pull requests opened with the default token don't start workflows, so the Version Packages one could never pass its checks.
2. Add its client ID as the Actions variable `RELEASE_APP_CLIENT_ID`, and its private key as the Actions secret `RELEASE_APP_PRIVATE_KEY`.
3. npm only accepts a trusted publisher for a package that exists. If this one doesn't yet, publish a placeholder by hand, once, as `0.0.0-beta.0` with the `latest` tag. The `beta` in its version matters: Changesets publishes betas as `latest` only while every version on npm is a beta.
4. On npm, add this repository and `push-release.yaml` as the package's trusted publisher, and allow it to run `npm publish`. A new trusted publisher expires unless it publishes within two days, so do this right before a release.

## Labels

Labels live in `.github/labels.json` and are applied when a change to that file reaches `main`.
