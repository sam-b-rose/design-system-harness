# The harness

The design system provides the *what*: components, tokens and the rules for
using them. The harness provides the *how*: it delivers that knowledge to the
agent, constrains its choices and verifies its output.

```mermaid
flowchart TB
    subgraph pkg["@acme/ds (packages/ds)"]
        system[("<b>System</b><br/>src")] -- "pnpm docs:build" --> ingredients[("<b>Ingredients</b><br/>docs, data")]
        guidance[("templates/AGENTS.md<br/>skills")]
    end
    guidance -- "ds init" --> map & recipe
    task([UI task]) --> map
    subgraph session["One agent session, in the app"]
        map["<b>Map</b><br/>AGENTS.md"] --> recipe["<b>Recipe</b><br/>.claude/skills/build-ui"]
        recipe --> retrieve["<b>Equipment</b><br/>@acme/ds-cli: ds docs get · ds docs search · ds exports · ds tokens list"]
        retrieve --> write["Write the code<br/>ds add, then edit"]
        write --> check{"<b>Tier 1: checks</b><br/>ds check, run by the edit hook"}
        check -- "problems, each naming the fix" --> write
    end
    check -- passes --> done([Done])
    ingredients -. "installed @acme/ds" .-> retrieve
    done -.-> evals["<b>Tier 2: evals</b><br/>pnpm evals, scored against<br/>evals/baseline.json"]
    evals -. "where the system or<br/>the harness needs work" .-> system
```

| Piece | Role | In this repo |
| --- | --- | --- |
| System | What good UI is made of | `packages/ds/`: components, prop types, tokens, `*.docs.md` with rule IDs |
| Map | What exists, where it is, how to proceed | `playground/AGENTS.md` (written by `ds init` from `packages/ds/templates/AGENTS.md`), `packages/ds/docs/llms.txt` |
| Recipes | Step-by-step workflows | `packages/ds/skills/`, copied to an app's `.claude/skills/` by `ds init` |
| Ingredients | System data, loaded on demand | `packages/ds/docs/` and `packages/ds/data/`, compiled from the system by `scripts/build-docs.ts` |
| Equipment | How the agent reaches the system, and how checks run unasked | `@acme/ds-cli` (`packages/ds-cli/`): the `ds` CLI, `ds mcp`, and the edit hook (`.claude/settings.json` → `ds hook`) |
| Tier 1: checks | Catch mechanical errors in the session | `packages/ds-cli/checks/`: `tsc`, lint rules, audits |
| Tier 2: evals | Measure consistency and judgment over time | `evals/`: tasks with intent checks, runs, a team baseline |

The harness works through two mechanisms.

## Progressive disclosure

Each layer is small and points to the next, so the agent loads only what the
task needs.

| Layer | Loaded | Size |
| --- | --- | --- |
| The app's `AGENTS.md` block | Every session | 51 lines: five rules, the commands, which skill to read |
| `.claude/skills/<task>/SKILL.md` | When the task matches | 40 to 60 lines: rules and the workflow |
| `.claude/skills/build-ui/references/*.md` | Only the row the routing table names | 40 to 100 lines each |
| `ds docs get <Component>`, `ds tokens list`, `ds docs search` | Just before the agent uses a component or token | One component, about 50 lines |
| A `ds check` message | After the agent writes code | One problem, the fix, and the command to read next |

All the component docs together, `packages/ds/docs/llms-components.txt`, are 353
lines. A login form needs three of them: Button, Stack and TextField.

## Guardrails

| Guardrail | Enforced by | Source |
| --- | --- | --- |
| Only real exports | `ds/no-unknown-imports`, with a named replacement for each known hallucination | `packages/ds-cli/checks/rules/no-unknown-imports.ts`, `packages/ds/harness.config.ts` |
| Only real props | `tsc`. Guessed props fail the type check. | Prop types in `packages/ds/` |
| Token-only styling | `ds/no-raw-values` in `style`, `className` and CSS files | `packages/ds-cli/checks/rules/no-raw-values.ts`, `packages/ds-cli/checks/css-raw-values.ts` |
| One layout primitive | `ds/prefer-stack` | `packages/ds-cli/checks/rules/prefer-stack.ts` |
| Component rules | `audit/textfield-label`, `audit/one-primary-button`, each citing its rule ID | `packages/ds-cli/checks/audit/` |
| No way around them | Inline `eslint-disable` comments are ignored | `packages/ds-cli/checks/lint.ts` |
| Checks run unasked | The edit hook runs `ds check` on every file the agent writes | `.claude/settings.json`, `packages/ds-cli/cli/hook.ts` |
