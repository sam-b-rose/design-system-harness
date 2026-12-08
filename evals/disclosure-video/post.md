Does your design system need progressive disclosure for AI agents?

At 6 components, I couldn't measure a difference.
At 100, it was the difference between 26k and 88k tokens of context.

I gave an agent the same UI tasks and the same docs, delivered two ways:

→ Up front: every component doc pasted into AGENTS.md
→ On demand: a short AGENTS.md that tells it where to look

Median peak context:

• 6 components: 25k vs 25k
• 30 components: 41k vs 25k
• 100 components: 88k vs 26k

At 100 components, loading everything up front also cost about 3x as much per run. The task needed about 4 of those docs.

What it didn't change: quality. Up front passed 34 of 45 runs, on demand 35 of 45. This is about context and cost, not better UI.

Fine print:
• 90 runs on Claude Haiku 5.5: 3 tasks, 5 runs each, per setup and size
• Only 6 components are real. The rest are synthetic docs that no task needed, so this doesn't test whether look-alike components confuse an agent
• Nothing came close to filling Haiku's 1M token window
• In the video, each bar is 10k tokens and grey is everything that isn't a component doc. It shows one typical run

If your design system is small, inline it and move on. If it's growing, give your agent a map instead of the whole library.

Code and results: <add link>
