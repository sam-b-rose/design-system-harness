import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";
import config from "./config";
import { resolveTargets, runCheck, type Violation } from "../packages/ds-cli/checks";
import { ENTRY, fromRoot, PLAYGROUND_DIR, root } from "../scripts/repo";
import { loadCompilerOptions } from "../packages/ds-cli/cli/lib/typescript";
import { unmetIntent, type IntentCheck, type Task } from "./tasks";

export type Variant = "harness" | "no-harness";

export interface AgentRun {
  exitCode: number | null;
  seconds: number;
  turns: number | null;
  models: string[];
  output: string;
}

export interface AgentOptions {
  model?: string;
  positional: string[];
  flags: string[];
}

export interface Score {
  targetExists: boolean;
  files: { path: string; source: string }[];
  violations: Violation[];
  unmetIntent: IntentCheck[];
}

const DESIGN_SYSTEM = "@acme/ds";
const HARNESS_FILES = ["AGENTS.md", ".claude/", "ds.config.ts"];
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

function linkDependencies(workspace: string, variant: Variant): void {
  const source = fromRoot(PLAYGROUND_DIR, "node_modules");
  const modules = join(workspace, "node_modules");
  const bin = join(modules, ".bin");
  mkdirSync(bin, { recursive: true });
  for (const entry of readdirSync(source)) {
    if (entry === ".bin" || (variant === "no-harness" && entry === "@acme")) continue;
    symlinkSync(join(source, entry), join(modules, entry));
  }
  for (const entry of readdirSync(join(source, ".bin"))) {
    if (!entry.startsWith("ds")) symlinkSync(join(source, ".bin", entry), join(bin, entry));
  }
  if (variant === "harness") {
    writeFileSync(join(bin, "ds"), `#!/bin/sh\nexec node "${fromRoot("packages/ds-cli/bin/ds.js")}" "$@"\n`, { mode: 0o755 });
  }
}

function installCompiledDesignSystem(workspace: string): void {
  const entry = fromRoot(ENTRY);
  const sourceDir = dirname(entry);
  const packageDir = join(workspace, "node_modules", DESIGN_SYSTEM);
  const program = ts.createProgram([entry], {
    ...loadCompilerOptions(fromRoot("tsconfig.json")),
    noEmit: false,
    allowImportingTsExtensions: false,
    declaration: true,
    rootDir: sourceDir,
    outDir: join(packageDir, "dist"),
  });
  program.emit();

  const stylesheets = trackedFiles().filter((file) => fromRoot(file).startsWith(sourceDir) && file.endsWith(".css"));
  for (const file of stylesheets) {
    cpSync(fromRoot(file), join(packageDir, "dist", relative(sourceDir, fromRoot(file))));
  }
  const manifest = { name: DESIGN_SYSTEM, version: "1.0.0", type: "module", main: "dist/index.js", types: "dist/index.d.ts" };
  writeFileSync(join(packageDir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

function removeHarnessFromManifest(workspace: string): void {
  const file = join(workspace, "package.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.dependencies[DESIGN_SYSTEM] = "1.0.0";
  delete manifest.devDependencies[`${DESIGN_SYSTEM}-cli`];
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

export function createWorkspace(variant: Variant): string {
  const workspace = mkdtempSync(join(tmpdir(), `ds-${variant}-`));
  const isHarnessFile = (file: string) => HARNESS_FILES.some((prefix) => file.startsWith(prefix));
  const files = playgroundFiles().filter((file) => variant === "harness" || !isHarnessFile(file));
  for (const file of files) {
    mkdirSync(dirname(join(workspace, file)), { recursive: true });
    cpSync(fromRoot(PLAYGROUND_DIR, file), join(workspace, file));
  }
  linkDependencies(workspace, variant);

  if (variant === "no-harness") {
    installCompiledDesignSystem(workspace);
    removeHarnessFromManifest(workspace);
  } else {
    for (const copy of config.agent.instructionFileCopies) {
      cpSync(join(workspace, "AGENTS.md"), join(workspace, copy));
    }
  }
  return workspace;
}

export function agentPrompt(task: Task): string {
  return `${task.prompt} Use this repo's design system. Write it to ${task.target}.`;
}

export function parseAgentOptions(args: string[]): AgentOptions {
  const modelFlag = args.indexOf("--model");
  const model = modelFlag === -1 ? undefined : args[modelFlag + 1];
  const others = args.filter((_, index) => modelFlag === -1 || (index !== modelFlag && index !== modelFlag + 1));
  return {
    model,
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
      resolve({ exitCode: null, seconds: 0, turns: null, models: [], output: `Could not start ${config.agent.command}: ${error.message}` });
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      const seconds = Math.round((Date.now() - started) / 1000);
      resolve({ exitCode, seconds, ...readAgentOutput(stdout, stderr) });
    });
  });
}

function readAgentOutput(stdout: string, stderr: string): Pick<AgentRun, "turns" | "models" | "output"> {
  try {
    const parsed = JSON.parse(stdout);
    return {
      turns: typeof parsed.num_turns === "number" ? parsed.num_turns : null,
      models: Object.keys(parsed.modelUsage ?? {}).sort(),
      output: typeof parsed.result === "string" ? parsed.result : stdout,
    };
  } catch {
    return { turns: null, models: [], output: (stdout || stderr).trim() };
  }
}

export async function scoreWorkspace(workspace: string, task: Task, label: string): Promise<Score> {
  const scoringDir = fromRoot(SCORING_DIR, label);
  rmSync(scoringDir, { recursive: true, force: true });
  cpSync(join(workspace, APP_SOURCE), scoringDir, { recursive: true });

  const { files } = resolveTargets([relative(root, scoringDir)]);
  const original = (file: string) => join(PLAYGROUND_DIR, APP_SOURCE, relative(scoringDir, file));
  const violations = (await runCheck(files)).map((violation) => ({ ...violation, file: fromRoot(original(violation.file)) }));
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
