Does your design system need progressive disclosure for AI agents?

At 6 components, I couldn't measure a difference.
At 100, it was the difference between 26k and 88k tokens of context.

I gave an agent the same UI tasks and the same docs, delivered two ways:

→ Up front: every component doc pasted into AGENTS.md
→ On demand: a short AGENTS.md that tells it where to look

The difference is all in that one file. Going to up front at 100 components removed 9 lines and added 5,276:

- Run `pnpm ds docs get <Component>` before using a component.
+ (every component doc, pasted in)

Median peak context:

• 6 components: 25k vs 25k
• 30 components: 41k vs 25k
• 100 components: 88k vs 26k

At 100 components, loading everything up front also cost about 3x as much per run. The task needed about 4 of those docs.

Then I tried to trip it up with 36 look-alikes (Banner, Toast, Panel...) that share props and examples with real components.

Neither setup used one in 30 runs each. On demand did open some to check, which grew its peak to 31k. Up front was still at 85k.

What I couldn't show: better UI. Pass rates were 34 vs 35 of 45 with unrelated components, and 24 vs 28 of 30 with look-alikes. That last gap is too small to separate from chance. This is about context and cost.

Fine print:
• 150 runs on Claude Haiku 5.5, across 3 tasks
• Only 6 components are real. The other 94 are templated or copied docs for things no task needed
• Every look-alike's docs said what it was for and pointed back to the real component. A messier library could do worse
• Nothing came close to filling Haiku's 1M token window
• In the video, each bar is 10k tokens and grey is everything that isn't a component doc. It shows one typical run

If your design system is small, inline it and move on. If it's growing, give your agent a map instead of the whole library.

Code and results: <add link>
