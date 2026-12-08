import { statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { analyze, loadingTree, mixedAgents, type Analysis, type Item, type Section } from "./analyze";
import { html } from "./html";

const LARGE_FILE_TOKENS = 2000;
const TOP_HEADINGS = 10;

const printable = (text: string) => text.replace(/[\x00-\x1f\x7f-\x9f]/g, "");

function size(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

function headingLines(sections: Section[], count: (chars: number) => string, indent = ""): string[] {
  if (sections.length === 1 && sections[0].children.length > 0) return headingLines(sections[0].children, count, indent);
  const sorted = [...sections].sort((a, b) => b.chars - a.chars);
  const lines = sorted.slice(0, TOP_HEADINGS).map((section) => `${count(section.chars).padStart(9)}             ${indent}· ${printable(section.name)}`);
  const rest = sorted.slice(TOP_HEADINGS);
  if (rest.length > 0) {
    lines.push(`${count(rest.reduce((total, section) => total + section.chars, 0)).padStart(9)}             ${indent}· ${rest.length} more headings`);
  }
  return lines;
}

function summary(analysis: Analysis, ratio: number): string {
  const tokens = (chars: number) => Math.round(chars * ratio);
  const count = (chars: number) => `~${tokens(chars).toLocaleString("en-US")}`;
  const total = (items: Item[], key: "chars" | "bytes") => items.reduce((sum, item) => sum + item[key], 0);
  const line = (chars: number, bytes: number, label: string) => `${count(chars).padStart(9)}  ${size(bytes).padStart(9)}  ${label}`;
  const title = (name: string, items: Item[], note: string) =>
    `${name}  ${count(total(items, "chars"))} tokens, ${size(total(items, "bytes"))}${note}\n`;

  const out = [
    `context analyzer: ${printable(analysis.root)}`,
    `Token counts are estimates at ${ratio} tokens per character (--ratio to change).`,
    "",
    title("ALWAYS LOADED, at the first turn:", analysis.always, ""),
  ];
  for (const item of [...analysis.always].sort((a, b) => b.chars - a.chars)) {
    const how = item.from ? `imported by ${item.from.path}` : item.how === "auto" ? "" : item.how;
    out.push(line(item.chars, item.bytes, printable(how ? `${item.path}  (${how})` : item.path)));
    if (tokens(item.chars) >= LARGE_FILE_TOKENS) out.push(...headingLines(item.sections ?? [], count));
  }
  if (analysis.always.length === 0) out.push("  Nothing: no instruction files, rules or skills that this tool knows about.");
  const mixed = mixedAgents(analysis);
  if (mixed) out.push("", `  ${mixed}`);

  out.push("", title("ON DEMAND, only if the agent follows a pointer:", analysis.demand, ` in ${analysis.demand.length} files, if it read them all`));
  for (const { prefix, label, item, chars, bytes } of loadingTree(analysis, true)) {
    const note = item?.how === "inferred" ? "  (inferred)" : item?.how === "skill folder" ? "  (not linked)" : "";
    const text = `${prefix}${printable(label)}${note}`;
    out.push(chars === undefined ? `${" ".repeat(22)}${text}` : line(chars, bytes ?? 0, text));
  }

  if (analysis.commands.length > 0) {
    out.push("", "COMMANDS MENTIONED: on demand, output size unknown, nothing was run\n");
    for (const { command, forms } of analysis.commands) out.push(`  ${printable(command)}${forms > 1 ? `  (${forms} forms)` : ""}`);
  }
  if (analysis.skipped.length > 0) {
    out.push("", "NOT READ\n");
    for (const { target, reason, from } of analysis.skipped) out.push(printable(`  ${target}: ${reason} (from ${from})`));
  }
  return out.join("\n");
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string", default: "context-analyzer.html" }, ratio: { type: "string", default: "0.404" } },
});
const directory = resolve(positionals[0] ?? ".");
const ratio = Number(values.ratio);

if (!(ratio > 0) || positionals.length > 1 || !statSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
  console.error("Usage: context-analyzer [project directory] [--out <file.html>] [--ratio <tokens per character>]");
  process.exit(2);
}

const analysis = analyze(directory);
writeFileSync(values.out, html(analysis, ratio));
console.log(`${summary(analysis, ratio)}\n\nHTML report: ${resolve(values.out)}`);
