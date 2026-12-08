You measure your bundle size so users don't download bytes they don't need.

Do you measure what your agent loads before it even reads your request?

Matt Pocock puts the problem well in his guide to AGENTS.md:

"Every token in your AGENTS.md file gets loaded on every single request, regardless of whether it's relevant."

The fix is progressive disclosure: "give the agent only what it needs right now, and point it to other resources when needed."

I wanted to know what that's worth for a design system. I gave an agent the same UI tasks and docs two ways: every component doc pasted into AGENTS.md, or a short AGENTS.md that says where to look.

At 100 components:
• Peak context: 88k vs 26k tokens
• Input tokens per task: 597k vs 165k, because the docs ride along on every turn
• Cost: about 3x

At 6 components, peak context was the same. This starts to matter as your library grows.

So I built a context map: a bundle analyzer for your agent's context. It shows what loads on the first turn and what the agent only reaches if it needs it. For those two setups:

• Everything up front: ~66,000 tokens from your files before any work
• Progressive: ~850

pnpm context-map path/to/your/project

The guide also warns that a bloated file can confuse an agent. I couldn't show that. Pass rates showed no difference I could separate from chance, even after adding 36 look-alike components. In my tests this was about context and cost.

Fine print: 150 runs on Claude Haiku 5.5 across 3 tasks. Only 6 of the 100 components are real. The context map reads files without running anything, so its token counts are estimates.

Matt's guide: https://www.aihero.dev/a-complete-guide-to-agents-md#use-progressive-disclosure
Code and results: https://github.com/sam-b-rose/design-system-harness
