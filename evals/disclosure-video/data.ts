import { readFileSync, writeFileSync } from "node:fs";
import { fromRoot } from "../../scripts/repo";
import type { DisclosureRun } from "../disclosure";
import { SETUPS, type Setup } from "../disclosure-docs";
import { median, tokensPerChar } from "../disclosure-stats";

const file = process.argv[2];
if (!file) {
  console.error("Usage: pnpm exec tsx evals/disclosure-video/data.ts <disclosure.json>");
  process.exit(2);
}

const results: DisclosureRun[] = JSON.parse(readFileSync(fromRoot(file), "utf8")).results;
const ratio = tokensPerChar(results);
const size = Math.max(...results.map((result) => result.size));
const large = results.filter((result) => result.size === size);
const peak = (run: DisclosureRun) => Math.max(...run.contexts);

const gap = (task: string) => {
  const [upfront, ondemand] = SETUPS.map((setup) => median(large.filter((r) => r.task === task && r.setup === setup).map(peak)));
  return upfront / ondemand;
};
const tasks = [...new Set(large.map((result) => result.task))].sort((a, b) => gap(a) - gap(b));
const task = tasks[Math.floor(tasks.length / 2)];

function typical(setup: Setup): DisclosureRun {
  const runs = large.filter((result) => result.task === task && result.setup === setup);
  const passed = runs.filter((result) => result.passed);
  const middle = median(runs.map(peak));
  return (passed.length ? passed : runs).sort((a, b) => Math.abs(peak(a) - middle) - Math.abs(peak(b) - middle))[0];
}

function steps(run: DisclosureRun) {
  const tokens = (names: string[]) => names.reduce((sum, name) => sum + run.docChars[name], 0) * ratio;
  return run.contexts.map((context, turn) => {
    const loaded =
      run.setup === "upfront" ? run.loadedComponents : [...new Set(run.loads.filter((load) => load.turn <= turn).flatMap((load) => load.components))];
    return {
      context,
      used: Math.round(tokens(loaded.filter((name) => run.usedComponents.includes(name)))),
      unused: Math.round(tokens(loaded.filter((name) => !run.usedComponents.includes(name)))),
    };
  });
}

const [upfront, ondemand] = SETUPS.map(typical);
const docs = (run: DisclosureRun) => ({ loaded: run.loadedComponents.length, used: run.usedComponents });
const data = { task, size, upfront: steps(upfront), ondemand: steps(ondemand), docs: { upfront: docs(upfront), ondemand: docs(ondemand) } };
writeFileSync(fromRoot("evals/disclosure-video/data.js"), `window.DATA = ${JSON.stringify(data)};\n`);
console.log(`${task}, ${size} components. upfront run #${upfront.run}: ${peak(upfront)} peak. ondemand run #${ondemand.run}: ${peak(ondemand)} peak.`);
