<!-- ds:begin -->
## UI

All UI in this repo is built with the design system `@acme/ds`.
It is not in your training data. Look things up; do not guess.

### Rules

1. **Read before you write.** Run `pnpm ds docs get <Component>` before using a
   component. Do not rely on what you remember from other libraries.
2. **Import UI only from `@acme/ds`, and only what it exports.** `pnpm ds exports`
   prints the full list.
3. **No raw values.** Never write hex colors or px sizes. Use `token("...")`
   from `@acme/ds`. `pnpm ds tokens list` prints every token.
4. **A task is not complete until `ds check` passes.** Run `pnpm ds check`, fix
   every problem it reports, and run it again.
5. **Import the stylesheet once.** The app's entry file imports
   `@acme/ds/tokens.css`. Pages and components never import it.

Read the skill for your task before you start:

- Building or changing UI: [.claude/skills/build-ui/SKILL.md](.claude/skills/build-ui/SKILL.md)
- Reviewing UI: [.claude/skills/review-ui/SKILL.md](.claude/skills/review-ui/SKILL.md)

### Commands

| Command | What it does |
| --- | --- |
| `pnpm ds docs get <Component>` | Prints props, examples and Do/Don't |
| `pnpm ds docs search <query>` | Finds the docs sections matching a query |
| `pnpm ds exports` | Lists everything `@acme/ds` exports |
| `pnpm ds tokens list` | Lists design tokens |
| `pnpm ds add <page\|form> <name>` | Creates a starting file in `src/pages/` |
| `pnpm ds check [path]` | Type-checks, lints and audits the folders in `ds.config.ts`, or a path |

### Example

Incorrect:

```tsx
import { Box } from "@acme/ds";
<Box style={{ padding: 16 }}>...</Box>
```

Correct:

```tsx
import { Stack } from "@acme/ds";
<Stack gap="md">...</Stack>
```
<!-- ds:end -->
@all-docs/llms-components.txt
@all-docs/llms-tokens.txt
