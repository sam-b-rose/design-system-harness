import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface Section {
  name: string;
  chars: number;
  children: Section[];
}

export interface Item {
  path: string;
  chars: number;
  bytes: number;
  how: "auto" | "import" | "rule" | "skill description" | "rule description" | "pointer" | "skill folder" | "path rule" | "inferred";
  from?: Item;
  sections?: Section[];
}

export interface Command {
  command: string;
  forms: number;
  sources: string[];
}

export interface Skipped {
  target: string;
  reason: string;
  from: string;
}

export interface Analysis {
  root: string;
  always: Item[];
  demand: Item[];
  commands: Command[];
  skipped: Skipped[];
}

interface Doc {
  item: Item;
  file: string;
  text: string;
}

const ENTRIES = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", "GEMINI.md", ".github/copilot-instructions.md", ".cursorrules"];
const AGENTS: [pattern: RegExp, agent: string][] = [
  [/^\.claude\/|^CLAUDE(\.local)?\.md$/, "Claude Code"],
  [/^\.cursor/, "Cursor"],
  [/^\.github\//, "Copilot"],
  [/^GEMINI\.md$/, "Gemini CLI"],
  [/^AGENTS\.md$/, "AGENTS.md"],
];
const CODEX_LIMIT_BYTES = 32 * 1024;
const DOC = /(\.(md|mdx|mdc|txt)|\.cursorrules)$/i;
const LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|^\s*\[[^\]^]+\]:\s*<?([^\s>]+)/gm;
const MENTION = /(?<![\w@./~-])(?:~\/|\.{1,2}\/)*[\w.@-]*(?:\/[\w.@-]+)*\.[A-Za-z][A-Za-z0-9]{0,7}(?![\w/-])/g;
const IMPORT = /(?<=^|\s)@((?:~\/|\.{0,2}\/)?[\w./@-]*[\w/-])/gm;
const PACKAGE = /@[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*|(?<=[`"'])[a-z0-9][\w.-]*(?=[`"'/])/g;
const RUNNERS = new Set(["pnpm", "npm", "npx", "yarn", "bun", "deno", "make", "just", "cargo", "go", "python", "python3", "uv", "bundle", "rake"]);
const SHELLS = ["", "sh", "bash", "shell", "zsh", "console"];

function within(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function isEnv(path: string): boolean {
  return path.split(sep).some((segment) => segment.startsWith(".env"));
}

function stats(path: string) {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}

function realpath(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

function walk(directory: string, boundary: string, visited = new Set<string>()): string[] {
  const real = realpath(directory);
  if (!real || !within(boundary, real) || visited.has(real) || !stats(real)?.isDirectory()) return [];
  visited.add(real);
  return readdirSync(directory)
    .filter((name) => !name.startsWith(".env"))
    .sort()
    .flatMap((name) => {
      const path = join(directory, name);
      return stats(path)?.isDirectory() ? walk(path, boundary, visited) : [path];
    });
}

function scan(text: string) {
  let fence: { mark: string; lang: string } | undefined;
  return text.split(/(?<=\n)/).map((line) => {
    const match = line.match(/^\s*(`{3,}|~{3,})\s*([\w-]*)/);
    if (!fence) {
      if (!match) return { line, code: false, marker: false, lang: "" };
      fence = { mark: match[1], lang: match[2] };
      return { line, code: true, marker: true, lang: fence.lang };
    }
    const { lang } = fence;
    const closes = Boolean(match && match[1].startsWith(fence.mark) && !match[2]);
    if (closes) fence = undefined;
    return { line, code: true, marker: closes, lang };
  });
}

function withIntro(section: Section): Section {
  if (section.children.length === 0) return section;
  const intro = section.chars - section.children.reduce((total, child) => total + child.chars, 0);
  const children = section.children.map(withIntro);
  if (intro > 0) children.unshift({ name: "(intro)", chars: intro, children: [] });
  return { ...section, children };
}

function sections(text: string): Section[] {
  const top = { name: "", chars: 0, children: [] as Section[], level: 0 };
  const stack = [top];
  for (const { line, code } of scan(text)) {
    const heading = code ? null : line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const section = { name: heading[2], chars: 0, children: [], level: heading[1].length };
      while (stack[stack.length - 1].level >= section.level) stack.pop();
      stack[stack.length - 1].children.push(section);
      stack.push(section);
    }
    for (const open of stack) open.chars += line.length;
  }
  return withIntro(top).children;
}

function frontmatter(text: string): Record<string, string> {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const fields: Record<string, string> = {};
  let key = "";
  for (const line of block.split(/\r?\n/)) {
    const field = line.match(/^([\w-]+):\s*(.*)$/);
    if (field) [, key, fields[key]] = field;
    else if (key) fields[key] = `${fields[key]} ${line.trim()}`.trim();
  }
  return fields;
}

function pointers(text: string) {
  const links = [...text.matchAll(LINK)].map((match) => ({ target: match[1] ?? match[2], link: true }));
  const mentions = [...text.replace(/\b[a-z][\w+.-]*:\/\/\S+/gi, " ").matchAll(MENTION)].map((match) => ({ target: match[0], link: false }));
  return [...links, ...mentions]
    .map(({ target, link }) => ({ target: target.replace(/[#?].*$/, "").replace(/%20/g, " "), link }))
    .filter(({ target }) => target && !/^[a-z][\w+.-]*:/i.test(target));
}

export function analyze(directory: string): Analysis {
  const root = resolve(directory);
  const realRoot = realpathSync(root);
  const always: Item[] = [];
  const demand: Item[] = [];
  const queue: Doc[] = [];
  const seen = new Map<string, Item>();
  const skipped = new Map<string, Skipped>();
  const commands = new Map<string, { forms: Set<string>; sources: Set<string> }>();
  let next = 0;

  const name = (file: string) => relative(root, file).split(sep).join("/");

  function skip(target: string, reason: string, from: string): void {
    skipped.set(`${target}\n${from}`, { target, reason, from });
  }

  function isPackageDoc(file: string, real: string): boolean {
    const match = name(file).match(/^node_modules\/((?:@[^/]+\/)?[^/@.][^/]*)\/(?:docs\/.+\.(?:md|mdx|txt)|llms[^/]*\.txt|README\.md)$/);
    if (!match || !DOC.test(real)) return false;
    const home = join(root, "node_modules", match[1]);
    return Boolean(stats(join(home, "package.json"))) && within(realpathSync(home), real);
  }

  function open(file: string, from: string) {
    const refuse = (reason: string) => void skip(name(file), reason, from);
    if (!within(root, file)) return refuse("outside the project");
    if (isEnv(relative(root, file))) return refuse(".env file, never read");
    const real = realpath(file);
    if (!real || !stats(real)?.isFile()) return;
    if (isEnv(basename(real)) || (within(realRoot, real) && isEnv(relative(realRoot, real)))) return refuse(".env file, never read");
    if (!within(realRoot, real) && !isPackageDoc(file, real)) return refuse("symlink leads outside the project");
    const text = readFileSync(real, "utf8");
    if (text.includes("\0")) return;
    return { real, text };
  }

  function add(list: Item[], file: string, how: Item["how"], from?: Item): Doc | undefined {
    const opened = open(file, from?.path ?? "auto-load");
    if (!opened || seen.has(opened.real)) return;
    const item: Item = { path: name(file), chars: opened.text.length, bytes: Buffer.byteLength(opened.text), how, from };
    seen.set(opened.real, item);
    list.push(item);
    const doc = { item, file, text: opened.text };
    if (DOC.test(file)) queue.push(doc);
    return doc;
  }

  function load(file: string, how: Item["how"], from?: Item): void {
    const doc = add(always, file, how, from);
    if (!doc) return;
    doc.item.sections = sections(doc.text);
    const prose = scan(doc.text)
      .filter(({ code }) => !code)
      .map(({ line }) => line.replace(/(`+)[\s\S]*?\1/g, " "))
      .join("");
    for (const [, target] of prose.matchAll(IMPORT)) {
      if (target.startsWith("~")) skip(target, "outside the project", doc.item.path);
      else load(resolve(dirname(file), target), "import", doc.item);
    }
  }

  function isCommand(word: string): boolean {
    return RUNNERS.has(word) || (/^[\w-]+$/.test(word) && Boolean(stats(join(root, "node_modules/.bin", word))));
  }

  function collectCommands({ item, text }: Doc): void {
    const spans = scan(text).flatMap(({ line, code, marker, lang }) => {
      if (!code) return [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
      return !marker && SHELLS.includes(lang) ? [line] : [];
    });
    for (const span of spans) {
      let words = span.trim().replace(/\s+#.*$/, "").replace(/^\$\s+/, "").replace(/\\\|/g, "|").split(/\s+/);
      if (words.length < 2 || !isCommand(words[0]) || words.some((word) => word.endsWith(":"))) continue;
      if (RUNNERS.has(words[0]) && !RUNNERS.has(words[1]) && isCommand(words[1])) words = words.slice(1);
      const form = words.join(" ");
      const command = form.replace(/<[^>]*>|\[[^\]]*\]|"[^"]*"/g, "<…>").replace(/(?<= )[A-Z]\w*(?= |$)/g, "<…>");
      const entry = commands.get(command) ?? { forms: new Set<string>(), sources: new Set<string>() };
      entry.forms.add(form);
      entry.sources.add(item.path);
      commands.set(command, entry);
    }
  }

  function follow(doc: Doc): void {
    collectCommands(doc);
    const bases = [dirname(doc.file)];
    if (!doc.item.path.startsWith("node_modules/")) bases.push(root);
    for (const { target, link } of pointers(doc.text)) {
      if (target.startsWith("~/")) {
        skip(target, "outside the project", doc.item.path);
        continue;
      }
      const candidates = bases.map((base) => resolve(base, target));
      if (target.startsWith("/")) candidates.push(join(root, target));
      const found = candidates.find((file) => within(root, file) && stats(file)?.isFile());
      if (found) add(demand, found, "pointer", doc.item);
      else if ((link || target.startsWith("../")) && !target.startsWith("/") && !within(root, candidates[0])) {
        skip(target, "outside the project", doc.item.path);
      }
    }
  }

  function drain(): void {
    while (next < queue.length) follow(queue[next++]);
  }

  for (const entry of ENTRIES) load(join(root, entry), "auto");

  const pathRules: string[] = [];
  for (const file of walk(join(root, ".claude/rules"), realRoot).filter((path) => DOC.test(path))) {
    const opened = open(file, "auto-load");
    if (opened && "paths" in frontmatter(opened.text)) pathRules.push(file);
    else load(file, "rule");
  }

  for (const file of walk(join(root, ".github/instructions"), realRoot).filter((path) => path.endsWith(".instructions.md"))) {
    const applyTo = frontmatter(open(file, "auto-load")?.text ?? "").applyTo?.replace(/["']/g, "");
    if (applyTo === "**") load(file, "rule");
    else pathRules.push(file);
  }

  const listedRules: { file: string; listed: Item }[] = [];
  for (const file of walk(join(root, ".cursor/rules"), realRoot).filter((path) => path.endsWith(".mdc"))) {
    const { alwaysApply, globs, description } = frontmatter(open(file, "auto-load")?.text ?? "");
    if (alwaysApply === "true") load(file, "rule");
    else if (globs || !description) pathRules.push(file);
    else {
      const listed: Item = { path: name(file), chars: description.length, bytes: Buffer.byteLength(description), how: "rule description" };
      always.push(listed);
      listedRules.push({ file, listed });
    }
  }

  const skills: { folder: string; listed?: Item }[] = [];
  const skillsRoot = join(root, ".claude/skills");
  const skillsReal = realpath(skillsRoot);
  const folders = skillsReal && within(realRoot, skillsReal) ? readdirSync(skillsRoot).sort() : [];
  for (const folder of folders.map((entry) => join(skillsRoot, entry))) {
    const file = join(folder, "SKILL.md");
    const opened = open(file, "skill listing");
    if (!opened) continue;
    const fields = frontmatter(opened.text);
    if (fields["disable-model-invocation"] === "true") {
      skills.push({ folder });
      continue;
    }
    const listing = `${fields.name ?? basename(folder)}: ${fields.description ?? ""}`;
    const listed: Item = { path: name(file), chars: listing.length, bytes: Buffer.byteLength(listing), how: "skill description" };
    always.push(listed);
    skills.push({ folder, listed });
  }

  while (next < queue.length && queue[next].item.how !== "pointer") follow(queue[next++]);
  for (const { folder, listed } of skills) add(demand, join(folder, "SKILL.md"), "pointer", listed);
  for (const { file, listed } of listedRules) add(demand, file, "pointer", listed);
  for (const file of pathRules) add(demand, file, "path rule");
  drain();

  for (const { folder } of skills) {
    const real = realpath(join(folder, "SKILL.md"));
    for (const file of walk(folder, realRoot).filter((path) => DOC.test(path))) add(demand, file, "skill folder", real ? seen.get(real) : undefined);
  }
  drain();

  const instructions = queue.filter(({ item }) => always.includes(item) || item.path.startsWith(".claude/skills/"));
  for (const { item, text } of instructions) {
    for (const [packageName] of text.matchAll(PACKAGE)) {
      const home = join(root, "node_modules", packageName);
      const real = realpath(home);
      if (!within(join(root, "node_modules"), home) || !real || !stats(join(home, "package.json"))) continue;
      const index = readdirSync(real).filter((file) => /^llms[^/]*\.txt$/.test(file)).map((file) => join(home, file));
      const docs = walk(join(home, "docs"), real).filter((path) => DOC.test(path));
      const files = [...index, ...docs].sort((a, b) => Number(basename(b) === "llms.txt") - Number(basename(a) === "llms.txt"));
      for (const file of files) {
        add(demand, file, "inferred", item);
        drain();
      }
    }
  }

  return {
    root,
    always,
    demand,
    commands: [...commands].map(([command, { forms, sources }]) => ({ command, forms: forms.size, sources: [...sources] })),
    skipped: [...skipped.values()],
  };
}

export function notes({ always }: Analysis): string[] {
  const list: string[] = [];
  const found = new Set(always.flatMap((item) => AGENTS.find(([pattern]) => pattern.test(item.path))?.[1] ?? []));
  if (found.size > 1) {
    list.push(`Files for different agents are here (${[...found].join(", ")}). Not every agent loads all of them, so the total can be more than yours sees.`);
  }
  if (always.some((item) => item.path === "AGENTS.md" && item.bytes > CODEX_LIMIT_BYTES)) {
    list.push("AGENTS.md is over 32 KiB, Codex's default limit for project instructions, so Codex may not read all of it.");
  }
  return list;
}

export interface Row {
  prefix: string;
  label: string;
  item?: Item;
  chars?: number;
  bytes?: number;
}

const GROUP_AT = 5;

export function loadingTree({ demand }: Analysis, group: boolean): Row[] {
  const children = new Map<Item | undefined, Item[]>();
  for (const item of demand) children.set(item.from, [...(children.get(item.from) ?? []), item]);
  const rows: Row[] = [];

  function entries(items: Item[]): { item?: Item; row: Omit<Row, "prefix"> }[] {
    const leaves = new Map<string, Item[]>();
    for (const item of items) {
      if (!group || children.has(item)) continue;
      const key = `${dirname(item.path)} ${item.how}`;
      leaves.set(key, [...(leaves.get(key) ?? []), item]);
    }
    const grouped = [...leaves.values()].filter((files) => files.length >= GROUP_AT);
    const hidden = new Set(grouped.flat());
    const single = items
      .filter((item) => !hidden.has(item))
      .map((item) => ({ item, row: { label: item.path, item, chars: item.chars, bytes: item.bytes } }));
    const merged = grouped.map((files) => ({
      row: {
        label: `${dirname(files[0].path)}/ (${files.length} files)`,
        item: files[0],
        chars: files.reduce((total, file) => total + file.chars, 0),
        bytes: files.reduce((total, file) => total + file.bytes, 0),
      },
    }));
    return [...single, ...merged];
  }

  function visit(items: Item[], indent: string): void {
    const list = entries(items);
    list.forEach(({ item, row }, index) => {
      const last = index === list.length - 1;
      rows.push({ ...row, prefix: `${indent}${last ? "└─ " : "├─ "}` });
      if (item) visit(children.get(item) ?? [], `${indent}${last ? "   " : "│  "}`);
    });
  }

  for (const [from, items] of children) {
    if (from && demand.includes(from)) continue;
    const label = !from ? "(project rules)" : from.how === "skill description" ? `skill listing: ${from.path}` : from.how === "rule description" ? `rule listing: ${from.path}` : from.path;
    rows.push({ prefix: "", label });
    visit(items, "");
  }
  return rows;
}
