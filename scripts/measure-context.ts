import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PLAYGROUND_DIR, root } from "./repo";

const MODEL = "claude-haiku-5-5";
const PROMPT = "Which components does the design system provide? Answer in one sentence.";
const RUNS = Number(process.env.RUNS ?? 3);
const agentsFile = resolve(root, PLAYGROUND_DIR, "AGENTS.md");
const importedFile = resolve(root, PLAYGROUND_DIR, "llms-components.md");

const variants: Record<string, string> = {
  baseline: "",
  "one-line import": "\n@llms-components.md\n",
  "read instruction": "\nBefore answering, read llms.txt, llms-components.txt, llms-tokens.txt and every file in node_modules/@acme/ds/docs/components.\n",
};

interface Measurement {
  firstTurn: number;
  peak: number;
  turns: number;
  costUsd: number;
  toolCalls: number;
  filesRead: string[];
}

const median = (numbers: number[]) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

function measure(): Measurement {
  const { stdout } = spawnSync(
    "claude",
    ["-p", PROMPT, "--output-format", "stream-json", "--verbose", "--model", MODEL, "--no-session-persistence"],
    { cwd: resolve(root, PLAYGROUND_DIR), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const events = stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const contexts = new Map<string, number>();
  let toolCalls = 0;
  const filesRead: string[] = [];
  for (const event of events) {
    if (event.type !== "assistant" || event.parent_tool_use_id) continue;
    const { id, usage, content } = event.message;
    contexts.set(id, usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0));
    for (const part of content) {
      if (part.type !== "tool_use") continue;
      toolCalls++;
      if (part.name === "Read") filesRead.push(part.input.file_path.split("/").pop());
    }
  }
  const result = events.find((event) => event.type === "result");
  const sizes = [...contexts.values()];
  return { firstTurn: sizes[0], peak: Math.max(...sizes), turns: result.num_turns, costUsd: result.total_cost_usd, toolCalls, filesRead };
}

const original = readFileSync(agentsFile, "utf8");
const rows: Record<string, string | number>[] = [];
let baseline = 0;

try {
  for (const [name, addition] of Object.entries(variants)) {
    writeFileSync(agentsFile, original + addition);
    if (addition.includes("@llms-components.md")) copyFileSync(resolve(root, "packages/ds/docs/llms-components.txt"), importedFile);
    else rmSync(importedFile, { force: true });
    const runs = Array.from({ length: RUNS }, measure);
    const firstTurn = median(runs.map((run) => run.firstTurn));
    baseline ||= firstTurn;
    rows.push({
      variant: name,
      "first turn": firstTurn,
      "vs baseline": firstTurn - baseline,
      peak: median(runs.map((run) => run.peak)),
      turns: median(runs.map((run) => run.turns)),
      "cost $": Number(median(runs.map((run) => run.costUsd)).toFixed(4)),
      "tool calls": median(runs.map((run) => run.toolCalls)),
      "files read": [...new Set(runs.flatMap((run) => run.filesRead))].join(", ") || "none",
    });
  }
} finally {
  writeFileSync(agentsFile, original);
  rmSync(importedFile, { force: true });
}

console.table(rows);
