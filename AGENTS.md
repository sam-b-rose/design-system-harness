# AGENTS.md

This repo is the `@acme/ds` design system and the harness that ships with it.

UI built *with* the design system lives in `playground/`, which is set up like
a consumer's app. For a UI task, start the session in `playground/` and follow
its `AGENTS.md`.

## Where things are

- `packages/ds/`: `@acme/ds`. Components and tokens in `src/`, plus the docs,
  data, skills and templates that consumers' agents read.
- `packages/ds-cli/`: `@acme/ds-cli`, the `ds` CLI, checks, edit hook and MCP server.
- `playground/`: a consumer app, set up with `ds init`.
- `scripts/`, `tests/`, `evals/`: tooling for this repo. Never published.

## Rules

1. **Components use tokens.** Never write hex colors or px sizes in
   `packages/ds/src/`. `pnpm ds tokens list` prints every token.
2. **Do not edit generated files.** `packages/ds/docs/`, `packages/ds/data/`,
   `tokens.css` and the marked regions of the skill references come from
   `pnpm docs:build`. Edit the source and rebuild.
3. **Keep the playground in sync.** After changing `packages/ds/skills/` or
   `packages/ds/templates/AGENTS.md`, run `pnpm ds init playground`.
4. **A task is not complete until `ds check` passes.** Run `pnpm ds check`, then
   `pnpm docs:check` and `pnpm test`, and fix every problem they report.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm ds check [path]` | Checks `packages/ds/src/` (see `ds.config.ts`), or a path |
| `pnpm ds tokens list` | Lists design tokens |
| `pnpm docs:build` | Regenerates the docs and data in `packages/ds/` |
| `pnpm docs:check` | Fails if a generated file is out of date |
| `pnpm ds init <dir>` | Sets up an app's `AGENTS.md`, skills and edit hook |
| `pnpm lint` | Runs `ds check` here and in `playground/` |
| `pnpm test` | Tests the checks, CLI, hook, MCP server and agent-facing files |
