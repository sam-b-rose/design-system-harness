Design system maintainers: your docs now have a second reader, your consumers' coding agents.

You measure bundle size so users don't download bytes they don't need. Do you measure what your system loads into an agent's context?

As Matt Pocock's guide to AGENTS.md puts it: "Every token in your AGENTS.md file gets loaded on every single request, regardless of whether it's relevant."

Why a design system team should care:

1. Every consumer pays for your tokens

I gave an agent the same tasks and docs two ways: everything pasted into AGENTS.md, or a short file that says where to look. At 100 components, peak context was 88k vs 26k tokens, at about 3x the cost. At 6 components, peak context was the same. It matters as you grow.

2. Cheaper models become an option

In an earlier test of my whole harness (docs, CLI, skills and checks), the small model, Claude Haiku, passed 36 of 40 runs with it. Claude Opus without it passed 32, at about 30x the cost. Opus with it still did best, passing all 40.

3. You see your system the way an agent does

One task asked for a line of muted helper text. In 20 of 25 on-demand runs, the agent went searching my docs for it. I have no text component. That's a roadmap item nobody filed.

To measure the first one, use whatever tools work for your agent and system. In Claude Code, /context shows what your instruction files take up. In Gemini CLI, /memory show prints the instructions it sends. Check in an app that uses your system, so you see what your consumers' agents get.

I also wrote a script, a context analyzer, like a bundle analyzer for agent context. It shows what loads on the first turn and what the agent only reaches if it needs it. You can try it from a clone of the repo; it works best on a single app:

pnpm context-analyzer path/to/an/app

At 100 components, my files cost ~66,000 tokens up front and ~850 with progressive disclosure, before any work.

What progressive disclosure didn't do in my tests: produce better UI. Pass rates showed no difference I could separate from chance.

Fine print: the disclosure test was 150 runs on Haiku across 3 tasks, with only 6 of the 100 components real. The model comparison was a separate test: 8 tasks, 5 runs each, 6 components. The analyzer's token counts are estimates. Everything was measured in Claude Code; other agents load files differently.

Matt's guide: https://www.aihero.dev/a-complete-guide-to-agents-md#use-progressive-disclosure
Code and results: https://github.com/sam-b-rose/design-system-harness
