# @acme/ds

The example design system: six React components, typed tokens, and the docs, data, skills and templates that the harness reads. See the [repo README](../../README.md) for how the harness uses them.

## Build

`pnpm build:ds` compiles `src/` to `dist/` as plain ES modules that Node can load, so it works with SSR frameworks that leave `node_modules` out of the server bundle. It runs on `pnpm install` and before `dev`, `build`, `typecheck`, `lint` and `test`. The package ships `dist/`, never `src/`.

The JavaScript does not import CSS. An app imports `@acme/ds/tokens.css` once in its entry file, as `playground/src/main.tsx` does. `TextField` is marked `"use client"` for React Server Components.

## Gallery

`pnpm gallery` builds the package and opens a page that renders every file in `src/components/*/examples/`, grouped by component. It imports the examples where they live, so a new or changed example shows up without copying it anywhere. The gallery is in `gallery/`, outside `src/`, so it is not published, and eval workspaces never include it.

## Checking the examples

`docs:build` copies each component's `examples/` into its docs, so agents imitate them, and they import from `@acme/ds` like app code. At the repo root, `ds.config.ts` includes every `examples/` folder, and the root edit hook runs `ds check` when one changes.

Component source is not checked with the consumer rules: components import each other by relative path, and `Stack` is built from a `div`. Type-checking, `docs:check` and the guidance tests cover the source. Internal rules would belong in this repo's tooling, not in `@acme/ds-cli`.
