# Blog outline: measuring progressive disclosure

**Reader:** someone who maintains a design system.
**Takeaway:** measure what your system loads into an agent's context, the way you measure bundle size.

**Title options**
1. Bundle size, but for your agent's context
2. Your design system has a context budget
3. Measure your progressive disclosure

## 1. Hook
- You measure bundle size so users don't download bytes they don't need.
- Your docs now have a second reader: your consumers' coding agents.
- Link back to "Teaching agents your design system" (samrose.me/blog/ds-harness).

## 2. Your AGENTS.md is a bundle
- Matt Pocock's guide: "Every token in your AGENTS.md file gets loaded on every single request, regardless of whether it's relevant."
- Progressive disclosure: "give the agent only what it needs right now, and point it to other resources when needed."
- Show the change to AGENTS.md at 100 components: two `@` import lines add ~66k tokens to the first turn of every session.
- **Visual:** `assets/agents-md-diff.png`
- In a real app, those two lines would point at your package's docs. Here they import a copy with 100 components.
- Telling the agent to "read all the docs" isn't the same. It read in pages, and only 6 of 9 runs got all 100, at about 3x the cost.

## 3. How I measured it
- Same tasks and docs, two deliveries: up front, pasted into the instructions file, or on demand.
- Round one: 6, 30 and 100 components, 3 tasks, 5 runs each (90 runs).
- Round two: 100 components including look-alikes, 3 tasks, 10 runs each (60 runs).
- Only 6 components are real.
- Claude Code with Claude Haiku 5.5.
- Recorded context on every turn and every file the agent opened.
- A 9-run check of the two-line import matched pasting: same first-turn load and cost. Peak was 93k vs 88k, because the old rules still sent the agent to fetch some docs.

## 4. Why care: every consumer pays for your tokens
- **Visual:** `disclosure.mp4`. It shows one typical run (89k vs 26k); the table is across runs.

| Components | Peak context, up front / on demand | Cost per run |
| --- | --- | --- |
| 6 | 25k / 25k | $0.007 / $0.006 |
| 30 | 41k / 25k | $0.010 / $0.007 |
| 100 | 88k / 26k | $0.023 / $0.007 |

- Peak context is the median run.
- At 6 components there's nothing to save. Say so early.
- The docs ride along on every turn: 597k vs 165k input tokens per task at 100.
- Honest scale: Haiku's window is 1M tokens. This is about cost, not running out of room.

## 5. Why care: cheaper models become an option
- A separate, earlier test of the whole harness, not progressive disclosure alone: 8 tasks, 5 runs each, 6 components.

| Model | Without the harness | With it |
| --- | --- | --- |
| Haiku | 26 of 40, $0.007 | 36 of 40, $0.006 |
| Sonnet | 35 of 40, $0.09 | 40 of 40, $0.09 |
| Opus | 32 of 40, $0.18 | 40 of 40, $0.16 |

- Claim: Haiku with the harness does about as well as bigger models without it, for far less.
- Don't claim: it matches bigger models that have the harness.

## 6. Why care: you see your system the way an agent does
- I added 36 look-alikes (Banner, Toast, Panel). No run used one, in either setup.
- 29 of 30 on-demand runs opened at least one to check. Median peak was 31k, against 26k in round one.
- One task asked for muted helper text. In 20 of that task's 25 on-demand runs the agent searched for it. There's no text component.
- Point: what an agent searches for and rejects is feedback on your system.

## 7. What it didn't do
- No better UI that I could separate from chance: 34 vs 35 of 45, then 24 vs 28 of 30 with look-alikes.
- The guide also warns that a bloated AGENTS.md confuses agents. That didn't show up in my 3 tasks.
- The look-alike docs all pointed back to the real component. A messier library could do worse.

## 8. Measure yours
- Lead with: use whatever tools work for your agent and system.
  - Claude Code: `/context`
  - Gemini CLI: `/memory show` (prints the instructions, not their token count)
- Check in an app that uses your design system, to see what consumers' agents get.
- Then the script I used, a context analyzer. From a clone of the repo: `pnpm context-analyzer path/to/an/app`
  - Reads Claude Code, Cursor, Copilot, Gemini CLI and AGENTS.md files.
  - Works best on a single app. It misses AGENTS.md files in sub-packages, skills in `.agents/skills`, and package docs installed higher up in a monorepo.
- **Visual:** the up-front report, embedded, so readers can explore it:

  ```html
  <iframe src="/path/to/report-up-front.html" title="Context analyzer report, up front"
          width="100%" height="760" loading="lazy" style="border:0"></iframe>
  ```

- **Visual:** `assets/reports-side-by-side.png` for the comparison. `assets/report-on-demand.html` can be embedded the same way.
- At 100 components: ~66,000 tokens at the first turn up front, ~850 on demand.
- Try both: `pnpm context-analyzer playground`, then again after `git switch demo/up-front`.
- demo/up-front adds the two lines and a 100-component copy of the docs, since the playground's package has 6.
- In Claude Code, check with `/context`: playground/AGENTS.md is 697 tokens on demand. Up front, the two imported files add 64.8k and 817.
- `@` imports work in Claude Code and Gemini CLI. Other agents may not follow them.
- It shows what an agent could load, not what it did. Counts are estimates.

## 9. What to do this week
Suggestions, not tested.

- Measure what loads before any work, and find the largest part.
- Keep AGENTS.md to rules and pointers.
- Give the agent one way to fetch one component's docs.
- Read a few session logs and note what it searched for and didn't find.

## 10. Fine print and links
- Synthetic components are templated or copied, with purposes no task needed.
- Small sample: 3 tasks, one model for the disclosure test.
- Everything was measured in Claude Code. Other agents load files differently.
- Links: [Matt Pocock's guide](https://www.aihero.dev/a-complete-guide-to-agents-md#use-progressive-disclosure), the results, the repo.

## Before publishing (not part of the post)
- Push and merge the experiment branch, so the repo link shows the results and the analyzer.
- Push demo/up-front, or drop the "try both" step.
- Take the `/context` screenshots. Crop personal paths.
- Copy `assets/report-up-front.html` into the blog's static files and set the iframe's `src`.
