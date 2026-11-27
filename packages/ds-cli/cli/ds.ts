import { readFileSync } from "node:fs";
import { formatReport, resolveTargets, runCheck } from "../checks";
import { runVisualCheck } from "../checks/visual";
import { runHook } from "./hook";
import { getComponentDoc } from "./lib/docs";
import { designSystem } from "./lib/exports";
import { formatExports, formatTokens, type TextResult } from "./lib/format";
import { listTemplates, scaffold } from "./lib/scaffold";
import { PAGES_DIR } from "./lib/paths";
import { include } from "./lib/project";
import { init } from "./lib/init";
import { formatSearch } from "./lib/search";


const USAGE = `Usage: ds <command>

  ds docs get <Component>          Print a component's docs: props, examples, Do/Don't
  ds docs search <query>           Find the docs sections that best match a query
  ds exports                       List everything ${designSystem().package} exports
  ds tokens list [--category <c>]  List design tokens
  ds add <${listTemplates().join("|")}> <name>          Create a starting file in ${PAGES_DIR}/
  ds check [path...] [--visual]    Type-check, lint and audit files (default: ${include.join(", ")})
                                     --visual also renders each page in a browser and saves a screenshot
  ds init [dir] [--mcp]            Set up AGENTS.md, skills and the edit hook in a repo (default: .)
  ds hook                          Run ds check on the file in a PostToolUse hook payload on stdin
  ds mcp                           Start the MCP server on stdio

Run it through your package manager, e.g. pnpm ds <command>`;

function fail(message: string, exitCode: number): never {
  console.error(message);
  process.exit(exitCode);
}

function print(result: TextResult): void {
  if (!result.ok) fail(result.message, 1);
  console.log(result.text);
}

async function main(args: string[]): Promise<void> {
  const [command, ...rest] = args;

  if (command === "docs" && rest[0] === "get") {
    if (!rest[1]) fail(`Missing component name.\n\n${USAGE}`, 2);
    const result = getComponentDoc(rest[1]);
    if (!result.ok) fail(result.message, 1);
    console.log(result.markdown.trimEnd());
    return;
  }

  if (command === "docs" && rest[0] === "search") {
    const query = rest.slice(1).join(" ");
    if (!query) fail(`Missing search query.\n\n${USAGE}`, 2);
    print(formatSearch(query));
    return;
  }

  if (command === "exports") {
    console.log(formatExports());
    return;
  }

  if (command === "tokens" && rest[0] === "list") {
    const flag = rest.indexOf("--category");
    if (flag !== -1 && !rest[flag + 1]) fail(`Missing value for --category.\n\n${USAGE}`, 2);
    print(formatTokens(flag === -1 ? undefined : rest[flag + 1]));
    return;
  }

  if (command === "add") {
    print(scaffold(rest[0], rest[1]));
    return;
  }

  if (command === "check") {
    const { files, missing } = resolveTargets(rest.filter((arg) => arg !== "--visual"));
    if (missing.length > 0) fail(`Path not found: ${missing.join(", ")}`, 2);
    const violations = await runCheck(files);
    if (rest.includes("--visual")) {
      const visual = await runVisualCheck(files);
      if (!visual.ok) fail(visual.message, 2);
      violations.push(...visual.violations);
      console.log(`Screenshots: ${visual.screenshots.join(", ") || "no pages to render"}\n`);
    }
    console.log(formatReport(violations, files.length));
    process.exit(violations.length === 0 ? 0 : 1);
  }

  if (command === "init") {
    print(init(rest.find((arg) => !arg.startsWith("--")) ?? ".", { mcp: rest.includes("--mcp") }));
    return;
  }

  if (command === "hook") {
    const { exitCode, report } = await runHook(readFileSync(0, "utf8"));
    if (report) console.error(report);
    process.exit(exitCode);
  }

  if (command === "mcp") {
    const { createServer } = await import("../mcp/server");
    const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
    await createServer().connect(new StdioServerTransport());
    return;
  }

  fail(USAGE, command === undefined || command === "help" || command === "--help" ? 0 : 2);
}

await main(process.argv.slice(2));
