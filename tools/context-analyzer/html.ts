import { basename, dirname } from "node:path";
import { loadingTree, notes, type Analysis, type Item, type Section } from "./analyze";

interface Cell {
  label: string;
  title: string;
  chars: number;
  tone: string;
  children: Cell[];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const WIDTH = 1200;
const HEADER = 17;

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function squarify(cells: Cell[], area: Box): [Cell, Box][] {
  const sorted = cells.filter((cell) => cell.chars > 0).sort((a, b) => b.chars - a.chars);
  const total = sorted.reduce((sum, cell) => sum + cell.chars, 0);
  const scale = (area.w * area.h) / total;
  const placed: [Cell, Box][] = [];
  let { x, y, w, h } = area;
  let start = 0;
  while (start < sorted.length) {
    const side = Math.min(w, h);
    const worst = (end: number) => {
      const sizes = sorted.slice(start, end).map((cell) => cell.chars * scale);
      const sum = sizes.reduce((a, b) => a + b, 0);
      return Math.max((side * side * sizes[0]) / (sum * sum), (sum * sum) / (side * side * sizes[sizes.length - 1]));
    };
    let end = start + 1;
    while (end < sorted.length && worst(end + 1) <= worst(end)) end++;
    const row = sorted.slice(start, end);
    const sum = row.reduce((a, cell) => a + cell.chars * scale, 0);
    const thickness = sum / side;
    let offset = 0;
    for (const cell of row) {
      const length = (cell.chars * scale) / thickness;
      placed.push([cell, w >= h ? { x, y: y + offset, w: thickness, h: length } : { x: x + offset, y, w: length, h: thickness }]);
      offset += length;
    }
    if (w >= h) [x, w] = [x + thickness, w - thickness];
    else [y, h] = [y + thickness, h - thickness];
    start = end;
  }
  return placed;
}

function cellsHtml(cells: Cell[], width: number, height: number): string {
  return squarify(cells, { x: 0, y: 0, w: width, h: height })
    .map(([cell, box]) => {
      const position = `left:${(box.x / width) * 100}%;top:${(box.y / height) * 100}%;width:${(box.w / width) * 100}%;height:${(box.h / height) * 100}%`;
      const label = box.w > 34 && box.h > 15 ? `<span>${escape(cell.label)}</span>` : "";
      const inner = box.w > 50 && box.h > 40 && cell.children.length > 0;
      const nested = inner ? `<div class="inner">${cellsHtml(cell.children, box.w - 6, box.h - HEADER - 4)}</div>` : "";
      return `<div class="cell ${cell.tone}" style="${position}" title="${escape(cell.title)}">${label}${nested}</div>`;
    })
    .join("");
}

export function html(analysis: Analysis, ratio: number): string {
  const tokens = (chars: number) => `~${Math.round(chars * ratio).toLocaleString("en-US")}`;
  const sum = (items: Item[]) => items.reduce((total, item) => total + item.chars, 0);
  const cell = (label: string, path: string, chars: number, tone: string, children: Cell[] = []): Cell => ({
    label: `${label} ${tokens(chars)}`,
    title: `${path}\n${tokens(chars)} tokens, ${chars.toLocaleString("en-US")} characters`,
    chars,
    tone,
    children,
  });
  const headings = (path: string, list: Section[]): Cell[] =>
    list.map((section) => cell(section.name, `${path} > ${section.name}`, section.chars, "always", headings(`${path} > ${section.name}`, section.children)));

  const always = analysis.always.map((item) => {
    if (item.how === "skill description") return cell(`${basename(dirname(item.path))} description`, `${item.path} (name and description)`, item.chars, "always");
    if (item.how === "rule description") return cell(`${basename(item.path)} description`, `${item.path} (description)`, item.chars, "always");
    return cell(item.path, item.path, item.chars, "always", headings(item.path, item.sections ?? []));
  });

  const folders = new Map<string, Item[]>();
  for (const item of analysis.demand) folders.set(dirname(item.path), [...(folders.get(dirname(item.path)) ?? []), item]);
  const tone = (item: Item) => (item.how === "inferred" ? "inferred" : "demand");
  const demand = [...folders].map(([folder, items]) =>
    cell(
      folder === "." ? "./" : `${folder}/`,
      folder,
      sum(items),
      items.every((item) => item.how === "inferred") ? "inferred" : "demand",
      items.map((item) => cell(basename(item.path), item.path, item.chars, tone(item))),
    ),
  );

  const breakdown = (list: Section[]): string =>
    list.length === 0
      ? ""
      : `<ul>${[...list]
          .sort((a, b) => b.chars - a.chars)
          .map((section) => `<li><b>${tokens(section.chars)}</b> ${escape(section.name)}${breakdown(section.children)}</li>`)
          .join("")}</ul>`;

  const alwaysRows = [...analysis.always]
    .sort((a, b) => b.chars - a.chars)
    .map((item) => {
      const how = item.from ? `imported by ${item.from.path}` : item.how === "auto" ? "auto-loaded" : item.how;
      const detail = item.sections?.length ? `<details><summary>by heading</summary>${breakdown(item.sections)}</details>` : "";
      return `<tr><td>${tokens(item.chars)}</td><td>${item.bytes.toLocaleString("en-US")} B</td><td>${escape(item.path)} <em>${escape(how)}</em>${detail}</td></tr>`;
    })
    .join("");

  const demandRows = loadingTree(analysis, false)
    .map(({ prefix, label, item, chars, bytes }) => {
      const note = item?.how === "inferred" ? " <em>inferred from a package name</em>" : item?.how === "skill folder" ? " <em>in skill folder, not linked</em>" : "";
      const size = chars === undefined ? "<td></td><td></td>" : `<td>${tokens(chars)}</td><td>${bytes?.toLocaleString("en-US")} B</td>`;
      return `<tr>${size}<td class="tree"><i>${prefix}</i>${escape(label)}${note}</td></tr>`;
    })
    .join("");

  const commandRows = analysis.commands
    .map(({ command, forms, sources }) => `<tr><td>${escape(command)}</td><td>${forms > 1 ? `${forms} forms` : ""}</td><td><em>${escape(sources.join(", "))}</em></td></tr>`)
    .join("");

  const skippedRows = analysis.skipped
    .map(({ target, reason, from }) => `<tr><td>${escape(target)}</td><td>${escape(reason)}</td><td><em>from ${escape(from)}</em></td></tr>`)
    .join("");

  const first = sum(analysis.always);
  const later = sum(analysis.demand);
  const share = (chars: number) => (first + later ? (chars / (first + later)) * 100 : 0);
  const map = (cells: Cell[], height: number) =>
    cells.some((entry) => entry.chars > 0) ? `<div class="map" style="height:${height}px">${cellsHtml(cells, WIDTH, height)}</div>` : "<p>Nothing found.</p>";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>context analyzer: ${escape(basename(analysis.root))}</title>
<style>
  body { margin: 0 auto; padding: 40px 24px; max-width: ${WIDTH}px; background: #0a0e11; color: #c9d1d9; font: 13px/1.5 Menlo, monospace; }
  h1 { margin: 0; font-size: 28px; font-weight: 400; }
  h2 { margin: 40px 0 10px; font-size: 16px; font-weight: 400; }
  p, em, summary { color: #6e7681; font-style: normal; }
  .totals { display: flex; gap: 64px; margin: 24px 0 12px; }
  .totals strong { display: block; font-size: 56px; font-weight: 400; line-height: 1.2; }
  .red { color: #f85149; }
  .blue { color: #58a6ff; }
  .bar { display: flex; height: 14px; background: #1c2228; }
  .bar div:first-child { background: #f85149; min-width: 2px; }
  .bar div:last-child { background: #58a6ff; }
  .map, .inner { position: relative; }
  .inner { position: absolute; inset: ${HEADER}px 2px 2px 2px; }
  .cell { position: absolute; box-sizing: border-box; overflow: hidden; border: 1px solid; box-shadow: inset 0 0 0 1px #0a0e11; }
  .cell span { display: block; padding: 0 4px; font-size: 11px; line-height: ${HEADER - 2}px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cell:hover { filter: brightness(1.5); }
  .always { background: rgba(248, 81, 73, 0.13); border-color: rgba(248, 81, 73, 0.7); }
  .demand { background: rgba(88, 166, 255, 0.11); border-color: rgba(88, 166, 255, 0.65); }
  .inferred { background: rgba(110, 118, 129, 0.13); border-color: #6e7681; }
  table { border-collapse: collapse; width: 100%; }
  td { padding: 1px 16px 1px 0; vertical-align: top; }
  td:nth-child(-n+2) { white-space: nowrap; }
  .sized td:nth-child(-n+2) { text-align: right; width: 1%; }
  .tree { white-space: pre; }
  .tree i { color: #4a525b; font-style: normal; }
  ul { margin: 0; padding-left: 18px; list-style: none; }
  li b { display: inline-block; min-width: 72px; font-weight: 400; color: #d29922; }
</style>
</head>
<body>
<h1>context analyzer</h1>
<p>${escape(analysis.root)}</p>
<div class="totals">
  <div class="red"><strong>${tokens(first)}</strong>tokens always loaded, at the first turn</div>
  <div class="blue"><strong>${tokens(later)}</strong>tokens on demand, if every file were read (${analysis.demand.length} files)</div>
</div>
<div class="bar"><div style="width:${share(first)}%"></div><div style="width:${share(later)}%"></div></div>
<p>Token counts are estimates at ${ratio} tokens per character. The agent's own system prompt, tools and user-level files are not included.</p>
${notes(analysis).map((note) => `<p>${escape(note)}</p>`).join("")}
<h2 class="red">always loaded</h2>
${map(always, 480)}
<table class="sized">${alwaysRows}</table>
<h2 class="blue">on demand: loaded only if the agent follows a pointer</h2>
<p>Grouped by folder. Grey is not linked from any file: package docs found through a package name in the instructions. Files that repeat each other are each counted.</p>
${map(demand, 420)}
<h2>loading path</h2>
<table class="sized">${demandRows}</table>
${commandRows ? `<h2>commands mentioned</h2><p>On demand, output size unknown. Nothing was run.</p><table>${commandRows}</table>` : ""}
${skippedRows ? `<h2>not read</h2><table>${skippedRows}</table>` : ""}
</body>
</html>
`;
}
