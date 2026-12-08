import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import config from "./config";
import { resolveTargets, runCheck, type Violation } from "../packages/ds-cli/checks";
import { DS_DIR, fromRoot, PLAYGROUND_DIR, root } from "../scripts/repo";
import { describeIntent, intentSnippet, unmetIntent, type IntentCheck, type Task } from "./tasks";

export const VARIANTS = ["none", "docs", "docs-cli", "docs-cli-agents", "full"] as const;
export type Variant = (typeof VARIANTS)[number];

interface Layer {
  packageFiles: string[];
  playgroundFiles: string[];
  cli?: true;
}

const LAYERS: Record<Variant, Layer> = {
  none: { packageFiles: ["dist"], playgroundFiles: [] },
  docs: { packageFiles: ["docs", "data"], playgroundFiles: [] },
  "docs-cli": { packageFiles: ["templates/form.tsx", "templates/page.tsx"], playgroundFiles: ["ds.config.ts"], cli: true },
  "docs-cli-agents": { packageFiles: ["skills", "templates/AGENTS.md"], playgroundFiles: ["AGENTS.md", ".claude/skills/"] },
  full: { packageFiles: [], playgroundFiles: [".claude/settings.json"] },
};

const VARIANT_ALIASES: Record<string, Variant> = { harness: "full", "no-harness": "none" };

export interface AgentRun {
  exitCode: number | null;
  seconds: number;
  turns: number | null;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  models: string[];
  output: string;
}

export interface RunResult {
  task: string;
  variant: Variant;
  model: string | null;
  run: number;
  passed: boolean;
  checkPassed: boolean;
  intentPassed: boolean;
  problems: number;
  intentMet: number;
  intentTotal: number;
  agentExitCode: number | null;
  targetWritten: boolean;
  turns: number | null;
  seconds: number;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  models: string[];
  unmetIntent: { check: string; rule: string | null; snippet: string }[];
  violations: { rule: string; file: string; line: number; message: string; snippet: string }[];
  source: string | null;
  error: string | null;
}

export interface AgentOptions {
  model?: string;
  values: Record<string, string>;
  positional: string[];
  flags: string[];
}

export interface Score {
  targetExists: boolean;
  files: { path: string; source: string }[];
  violations: (Violation & { snippet: string })[];
  unmetIntent: IntentCheck[];
}

const DESIGN_SYSTEM = "@acme/ds";
const VALUE_OPTIONS = ["--model", "--models", "--variant", "--variants", "--runs", "--concurrency", "--include", "--resume", "--baseline-model", "--sizes", "--distractors"];
const APP_SOURCE = "src";
const AGENT_TIMEOUT_MS = 10 * 60 * 1000;
const SCORING_DIR = "evals/.tmp/agent";

function trackedFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter((file) => file && existsSync(fromRoot(file)));
}

function playgroundFiles(): string[] {
  const prefix = `${PLAYGROUND_DIR}/`;
  return trackedFiles()
    .filter((file) => file.startsWith(prefix))
    .map((file) => file.slice(prefix.length));
}

function layers(variant: Variant): Layer[] {
  return VARIANTS.slice(0, VARIANTS.indexOf(variant) + 1).map((name) => LAYERS[name]);
}

export function parseVariant(name: string): Variant {
  const variant = VARIANT_ALIASES[name] ?? name;
  if (!VARIANTS.includes(variant as Variant)) throw new Error(`Unknown variant "${name}". Use one of: ${VARIANTS.join(", ")}.`);
  return variant as Variant;
}

function linkDependencies(workspace: string, variant: Variant): void {
  const source = fromRoot(PLAYGROUND_DIR, "node_modules");
  const modules = join(workspace, "node_modules");
  const bin = join(modules, ".bin");
  mkdirSync(bin, { recursive: true });
  for (const entry of readdirSync(source)) {
    if (entry !== ".bin" && entry !== "@acme") symlinkSync(join(source, entry), join(modules, entry));
  }
  for (const entry of readdirSync(join(source, ".bin"))) {
    if (!entry.startsWith("ds")) symlinkSync(join(source, ".bin", entry), join(bin, entry));
  }
  mkdirSync(join(modules, "@acme"));
  if (layers(variant).some((layer) => layer.cli)) {
    symlinkSync(fromRoot("packages/ds-cli"), join(modules, `${DESIGN_SYSTEM}-cli`));
    writeFileSync(join(bin, "ds"), `#!/bin/sh\nexec node "${fromRoot("packages/ds-cli/bin/ds.js")}" "$@"\n`, { mode: 0o755 });
  }
}

function installDesignSystem(workspace: string, variant: Variant): void {
  const source = fromRoot(DS_DIR);
  if (!existsSync(join(source, "dist"))) {
    throw new Error(`${DESIGN_SYSTEM} is not built. Run: pnpm build:ds`);
  }
  const manifest = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
  const files = layers(variant).flatMap((layer) => layer.packageFiles);
  const target = join(workspace, "node_modules", DESIGN_SYSTEM);
  for (const file of files) cpSync(join(source, file), join(target, file), { recursive: true });
  writeFileSync(join(target, "package.json"), `${JSON.stringify({ ...manifest, files }, null, 2)}\n`);
}

function removeHarnessFromManifest(workspace: string): void {
  const file = join(workspace, "package.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.dependencies[DESIGN_SYSTEM] = JSON.parse(readFileSync(fromRoot(DS_DIR, "package.json"), "utf8")).version;
  delete manifest.devDependencies[`${DESIGN_SYSTEM}-cli`];
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

export function createWorkspace(variant: Variant): string {
  const workspace = mkdtempSync(join(tmpdir(), `ds-${variant}-`));
  const layerFiles = (all: Layer[]) => all.flatMap((layer) => layer.playgroundFiles);
  const included = layerFiles(layers(variant));
  const excluded = layerFiles(Object.values(LAYERS)).filter((prefix) => !included.includes(prefix));
  const files = playgroundFiles().filter((file) => !excluded.some((prefix) => file.startsWith(prefix)));
  for (const file of files) {
    mkdirSync(dirname(join(workspace, file)), { recursive: true });
    cpSync(fromRoot(PLAYGROUND_DIR, file), join(workspace, file));
  }
  linkDependencies(workspace, variant);
  installDesignSystem(workspace, variant);

  if (!layers(variant).some((layer) => layer.cli)) removeHarnessFromManifest(workspace);
  return workspace;
}

export function agentPrompt(task: Task): string {
  return `${task.prompt} Use this repo's design system. Write it to ${task.target}.`;
}

export function parseAgentOptions(args: string[]): AgentOptions {
  const values: Record<string, string> = {};
  const others: string[] = [];
  for (let index = 0; index < args.length; index++) {
    if (VALUE_OPTIONS.includes(args[index])) values[args[index].slice(2)] = args[++index];
    else others.push(args[index]);
  }
  return {
    model: values.model,
    values,
    positional: others.filter((arg) => !arg.startsWith("--")),
    flags: others.filter((arg) => arg.startsWith("--")),
  };
}

function agentArgs(model?: string): string[] {
  return model ? [...config.agent.args, "--model", model] : config.agent.args;
}

export function agentCommandLine(model?: string): string {
  return [config.agent.command, ...agentArgs(model)].join(" ");
}

export function runAgent(workspace: string, prompt: string, model?: string): Promise<AgentRun> {
  const args = agentArgs(model).map((arg) => arg.replace("{prompt}", prompt));
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(config.agent.command, args, { cwd: workspace, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill(), AGENT_TIMEOUT_MS);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ exitCode: null, seconds: 0, ...readAgentOutput("", `Could not start ${config.agent.command}: ${error.message}`) });
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      const seconds = Math.round((Date.now() - started) / 1000);
      resolve({ exitCode, seconds, ...readAgentOutput(stdout, stderr) });
    });
  });
}

type ModelUsage = Record<string, number | undefined>;

function readAgentOutput(stdout: string, stderr: string): Omit<AgentRun, "exitCode" | "seconds"> {
  try {
    const parsed = JSON.parse(stdout);
    const usage: ModelUsage[] = Object.values(parsed.modelUsage ?? {});
    const sum = (...keys: string[]) =>
      usage.length === 0 ? null : usage.reduce((total, model) => total + keys.reduce((subtotal, key) => subtotal + (model[key] ?? 0), 0), 0);
    return {
      turns: typeof parsed.num_turns === "number" ? parsed.num_turns : null,
      costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null,
      inputTokens: sum("inputTokens", "cacheReadInputTokens", "cacheCreationInputTokens"),
      outputTokens: sum("outputTokens"),
      models: Object.keys(parsed.modelUsage ?? {}).sort(),
      output: typeof parsed.result === "string" ? parsed.result : stdout,
    };
  } catch {
    return { turns: null, costUsd: null, inputTokens: null, outputTokens: null, models: [], output: (stdout || stderr).trim() };
  }
}

function snippetAt(source: string, line: number): string {
  const lines = source.split("\n").slice(line - 1, line + 3).map((text) => text.trim());
  const end = lines.findIndex((text) => text.includes(">"));
  return lines.slice(0, end === -1 ? 1 : end + 1).join(" ");
}

export async function scoreWorkspace(workspace: string, task: Task): Promise<Score> {
  const scoringDir = fromRoot(SCORING_DIR, basename(workspace));
  rmSync(scoringDir, { recursive: true, force: true });
  cpSync(join(workspace, APP_SOURCE), scoringDir, { recursive: true });

  const { files } = resolveTargets([relative(root, scoringDir)]);
  const original = (file: string) => join(PLAYGROUND_DIR, APP_SOURCE, relative(scoringDir, file));
  const violations = (await runCheck(files)).map((violation) => ({
    ...violation,
    file: fromRoot(original(violation.file)),
    snippet: snippetAt(readFileSync(violation.file, "utf8"), violation.line),
  }));
  const pagesDir = join(scoringDir, "pages");
  const written = files
    .filter((file) => file.startsWith(pagesDir))
    .map((file) => ({ path: original(file), source: readFileSync(file, "utf8") }));

  rmSync(scoringDir, { recursive: true, force: true });
  const target = join(workspace, task.target);
  const targetExists = existsSync(target);
  const intent = targetExists ? unmetIntent(readFileSync(target, "utf8"), task.intent) : task.intent;
  return { targetExists, files: written, violations, unmetIntent: intent };
}

export async function runTask(task: Task, variant: Variant, model: string | undefined, run: number): Promise<RunResult> {
  const workspace = createWorkspace(variant);
  const agent = await runAgent(workspace, agentPrompt(task), model);
  const score = await scoreWorkspace(workspace, task);
  const target = join(workspace, task.target);
  const source = score.targetExists ? readFileSync(target, "utf8") : null;
  rmSync(workspace, { recursive: true, force: true });

  const checkPassed = agent.exitCode === 0 && score.targetExists && score.violations.length === 0;
  const intentPassed = score.targetExists && score.unmetIntent.length === 0;
  return {
    task: task.id,
    variant,
    model: model ?? null,
    run,
    passed: checkPassed && intentPassed,
    checkPassed,
    intentPassed,
    problems: score.violations.length,
    intentMet: task.intent.length - score.unmetIntent.length,
    intentTotal: task.intent.length,
    agentExitCode: agent.exitCode,
    targetWritten: score.targetExists,
    turns: agent.turns,
    seconds: agent.seconds,
    costUsd: agent.costUsd,
    inputTokens: agent.inputTokens,
    outputTokens: agent.outputTokens,
    models: agent.models,
    unmetIntent: score.unmetIntent.map((check) => ({
      check: describeIntent(check),
      rule: check.rule ?? null,
      snippet: source === null ? "" : intentSnippet(source, check),
    })),
    violations: score.violations.map((violation) => ({
      rule: violation.rule,
      file: relative(root, violation.file),
      line: violation.line,
      message: violation.message,
      snippet: violation.snippet,
    })),
    source,
    error: agent.exitCode === 0 ? null : agent.output.slice(0, 500),
  };
}

export async function inPool<T>(jobs: (() => Promise<T>)[], concurrency: number): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next++;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  return results;
}

export function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} must be a positive integer, got "${value}".`);
  return number;
}
