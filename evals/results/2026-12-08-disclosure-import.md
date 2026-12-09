# Other ways to load every doc up front

100 components (6 real), Claude Code with Claude Haiku 5.5, tasks `empty-state`, `import-results` and `workspace-settings`. The first row comes from [2026-12-08-disclosure.md](2026-12-08-disclosure.md). The others were run with a one-off script, not `pnpm evals:disclosure`.

| Change to `AGENTS.md` | Runs | Context at first turn | Peak context, median | Cost per run, mean | Got all 100 docs | Passed |
| --- | --- | --- | --- | --- | --- | --- |
| Docs pasted in | 15 | 80k | 88k | $0.023 | 15 of 15 | 12 of 15 |
| `@` imports in place of pasted docs | 9 | 81k | 87k | $0.022 | 9 of 9 | 6 of 9 |
| Two `@` import lines added, nothing else changed | 9 | 81k | 93k | $0.023 | 9 of 9 | 6 of 9 |
| "Read all of `llms-components.txt` and `llms-tokens.txt`" | 9 | 15k | 103k | $0.066 | 6 of 9 | 7 of 9 |

With the "read" instruction, the three runs that did not get every doc got 66, 35 and 7 of them.
