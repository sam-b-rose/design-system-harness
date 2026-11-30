import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fromRoot } from "../scripts/repo";
import type { RunResult } from "./agent";

interface TaskRate {
  passed: number;
  runs: number;
  passRate: number;
}

interface Baseline {
  date: string;
  models: string[];
  tasks: Record<string, TaskRate>;
}

const BASELINE_FILE = fromRoot("evals/baseline.json");

export function readBaseline(): Baseline | undefined {
  return existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, "utf8")) : undefined;
}

export function taskRates(results: RunResult[]): Record<string, TaskRate> {
  const rates: Record<string, TaskRate> = {};
  for (const result of results) {
    const rate = (rates[result.task] ??= { passed: 0, runs: 0, passRate: 0 });
    rate.runs++;
    if (result.passed) rate.passed++;
    rate.passRate = rate.passed / rate.runs;
  }
  return rates;
}

export function comparedToBaseline(baseline: Baseline | undefined, task: string, now: TaskRate): string {
  const before = baseline?.tasks[task];
  if (!before || typeof before.runs !== "number") return "";
  const drop = before.passed * now.runs - now.passed * before.runs;
  const was = `(baseline: ${before.passed} of ${before.runs})`;
  if (drop > before.runs) return `  REGRESSED ${was}`;
  if (-drop > before.runs) return `  improved ${was}`;
  return "";
}

export function saveBaseline(baseline: Baseline | undefined, results: RunResult[], date: string): void {
  const models = [...new Set(results.flatMap((result) => result.models))];
  const next: Baseline = { date, models, tasks: { ...baseline?.tasks, ...taskRates(results) } };
  writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`);
}
