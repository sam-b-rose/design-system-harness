import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SETUPS = ["upfront", "ondemand"] as const;
export type Setup = (typeof SETUPS)[number];
export const DISTRACTORS = ["unrelated", "lookalike"] as const;
export type Distractors = (typeof DISTRACTORS)[number];

const LOOKALIKES: Record<string, [name: string, purpose: string][]> = {
  Alert: [
    ["Banner", "a site-wide announcement pinned above the app bar, such as planned maintenance"],
    ["Toast", "a transient notice in a screen corner that dismisses itself"],
    ["Callout", "an editorial tip inside a long help article"],
    ["Snackbar", "an undo prompt after a swipe action on touch devices"],
    ["Notification", "an entry in the notification center inbox"],
    ["SystemMessage", "an automated message inside a chat thread"],
  ],
  Button: [
    ["IconButton", "a toolbar action shown as an icon with no visible text"],
    ["ActionButton", "the floating action button on small touch screens"],
    ["SplitButton", "a default action joined to a menu of variants"],
    ["ToggleButton", "an on or off formatting control in an editor toolbar"],
    ["LinkButton", "a call to action on a marketing page that opens an external site"],
    ["LoadingButton", "a long-running export that reports its progress"],
  ],
  Card: [
    ["Panel", "a docked inspector region in a desktop style app frame"],
    ["Tile", "a clickable thumbnail in a media gallery"],
    ["Surface", "the backdrop layer behind a modal dialog"],
    ["Well", "an inset area for read-only log output"],
    ["Widget", "a draggable block on a customizable analytics dashboard"],
    ["Sheet", "a printable page in a document preview"],
  ],
  Heading: [
    ["Title", "the hero headline on a marketing landing page"],
    ["PageHeader", "the app frame header with breadcrumbs and an account menu"],
    ["SectionHeader", "a sticky group label inside a long scrolling list"],
    ["Headline", "an article headline in a news feed"],
    ["Subheading", "a byline under an article headline"],
    ["Caption", "a label under an image or chart"],
  ],
  Stack: [
    ["Row", "a record inside a data table"],
    ["Column", "a column definition inside a data table"],
    ["Group", "a set of related radio options"],
    ["Cluster", "grouped pins on a map"],
    ["Inline", "a keyboard shortcut hint within a sentence"],
    ["Layout", "the application frame with sidebar and content regions"],
  ],
  TextField: [
    ["TextArea", "multi-line comments and descriptions"],
    ["SearchField", "filtering a list as the user types"],
    ["NumberField", "numeric quantities with stepper arrows"],
    ["Input", "inline editing inside a table cell"],
    ["TextInput", "the message composer in a chat window"],
    ["FormField", "a read-only label and value pair on a record page"],
  ],
};

export const LOOKALIKE_NAMES = Object.values(LOOKALIKES).flatMap((entries) => entries.map(([name]) => name));

const SYNTHETIC: [name: string, purpose: string][] = [
  ["DatePicker", "a calendar date"], ["TimePicker", "a time of day"], ["DateRangePicker", "a start and end date"],
  ["Calendar", "a month of scheduled events"], ["ColorPicker", "a custom color"], ["Slider", "a number on a track"],
  ["Carousel", "a rotating set of slides"], ["Lightbox", "a full screen image"], ["ImageCropper", "the crop area of an image"],
  ["VideoPlayer", "a video with playback controls"], ["AudioPlayer", "an audio clip with playback controls"], ["Waveform", "the shape of an audio signal"],
  ["MapView", "an interactive map"], ["BarChart", "values compared across categories"], ["LineChart", "values over time"],
  ["AreaChart", "cumulative values over time"], ["PieChart", "parts of a whole"], ["ScatterPlot", "the relationship between two measures"],
  ["Heatmap", "intensity across a matrix"], ["Sparkline", "a compact trend line"], ["Gauge", "a value within a range"],
  ["Treemap", "nested proportions"], ["FunnelChart", "drop off between steps"], ["RadarChart", "several measures on radial axes"],
  ["GanttChart", "tasks along a schedule"], ["KanbanBoard", "work items in columns"], ["Timeline", "events in order"],
  ["TreeView", "a nested hierarchy"], ["Breadcrumbs", "the path to the current location"], ["Pagination", "movement between pages of results"],
  ["Stepper", "progress through numbered steps"], ["Tabs", "switching between related views"], ["Accordion", "collapsible blocks of content"],
  ["Drawer", "a panel that slides in from the side"], ["BottomSheet", "a panel that slides up on small screens"], ["Popover", "floating content anchored to a trigger"],
  ["Tooltip", "a short hint on hover or focus"], ["HoverCard", "a preview of a linked item"], ["ContextMenu", "actions on right click"],
  ["DropdownMenu", "a list of actions behind a trigger"], ["MenuBar", "desktop style application menus"], ["CommandPalette", "keyboard search for commands"],
  ["NavigationRail", "narrow primary navigation"], ["Sidebar", "persistent side navigation"], ["AppBar", "the top application bar"],
  ["Dock", "pinned shortcuts"], ["SplitPane", "two resizable regions"], ["ScrollArea", "a styled scrolling region"],
  ["VirtualList", "very long lists"], ["DataGrid", "editable rows and columns"], ["PivotTable", "grouped and summarized data"],
  ["CodeBlock", "highlighted source code"], ["DiffViewer", "changes between two files"], ["Terminal", "command output"],
  ["JsonViewer", "structured JSON data"], ["MarkdownViewer", "rendered markdown"], ["PdfViewer", "a PDF document"],
  ["RichTextEditor", "formatted text"], ["CodeEditor", "editable source code"], ["MentionInput", "text that mentions people"],
  ["EmojiPicker", "an emoji"], ["ReactionBar", "reactions to a post"], ["ChatBubble", "one chat message"],
  ["MessageList", "a conversation"], ["TypingIndicator", "someone composing a reply"], ["Avatar", "a person or team picture"],
  ["AvatarGroup", "several people in a row"], ["PresenceDot", "online status"], ["Rating", "a star score"],
  ["QrCode", "a scannable code"], ["Barcode", "a printable product code"], ["SignaturePad", "a drawn signature"],
  ["DrawingCanvas", "a freehand sketch"], ["PhoneInput", "a phone number with country code"], ["CurrencyInput", "an amount of money"],
  ["OtpInput", "a one time code"], ["TagInput", "a set of tags"], ["Combobox", "a searchable choice"],
  ["TransferList", "items moved between two lists"], ["Knob", "a rotary value"], ["Joystick", "a two axis direction"],
  ["Marquee", "continuously scrolling content"], ["Confetti", "a celebration effect"], ["Countdown", "time remaining until an event"],
  ["Stopwatch", "elapsed time"], ["WeatherTile", "current weather"], ["SeatMap", "seats to reserve"],
  ["FloorPlan", "rooms in a building"], ["OrgChart", "reporting lines"], ["MindMap", "branching ideas"],
  ["NodeEditor", "connected processing nodes"], ["Minimap", "an overview of a large canvas"], ["ZoomControls", "zooming a canvas"], ["Skeleton", "placeholder shapes while loading"],
];

export const MAX_SIZE = SYNTHETIC.length + 6;

const HEADER = "<!-- Generated by scripts/build-docs.ts. Do not edit. -->";

function summary(purpose: string): string {
  return `Displays ${purpose} using the design system's spacing, color and type tokens.`;
}

function doc(name: string, purpose: string): string {
  const slug = name.toLowerCase();
  return `# ${name}

${summary(purpose)}

## Import

\`\`\`tsx
import { ${name} } from "@acme/ds";
\`\`\`

## Props

| Prop | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| \`label\` | \`string\` | yes |  | Accessible name announced for ${purpose}. |
| \`items\` | \`${name}Item[]\` | yes |  | The data this component renders, in display order. |
| \`size\` | \`"sm" \\| "md" \\| "lg"\` | no | \`"md"\` | Overall density. Match the surrounding content. |
| \`loading\` | \`boolean\` | no | \`false\` | Shows a placeholder while data is on its way. |
| \`onSelect\` | \`(id: string) => void\` | no |  | Called when the user picks an item. |

## Examples

### Basic

\`\`\`tsx
import { ${name}, Stack } from "@acme/ds";

export function Basic${name}() {
  return (
    <Stack gap="sm">
      <${name} label="Example" items={[{ id: "1", title: "First" }]} />
    </Stack>
  );
}
\`\`\`

## Usage

Use \`${name}\` when the view is mainly about ${purpose}. Keep one per view so it stays the focus.

## Do

- \`${slug}/label\` Give every \`${name}\` a label that describes ${purpose}.
- \`${slug}/loading\` Set \`loading\` while data is being fetched.
- \`${slug}/order\` Pass items already sorted in the order people expect.

## Don't

- \`${slug}/no-raw\` Don't rebuild ${purpose} with raw elements. Use \`${name}\`.
- \`${slug}/no-style-props\` Don't pass \`style\` or \`className\`. \`${name}\` does not accept them.
- \`${slug}/no-nesting\` Don't place one \`${name}\` inside another.
`;
}

function edit(file: string, change: (text: string) => string): void {
  writeFileSync(file, change(readFileSync(file, "utf8")));
}

function replaceOnce(text: string, search: string | RegExp, replacement: string): string {
  const changed = text.replace(search, () => replacement);
  if (changed === text) throw new Error(`Expected to find ${search} in a design system file.`);
  return changed;
}

interface Added {
  name: string;
  summary: string;
  body: string;
  aliasOf?: string;
}

function lookalikeDoc(ds: string, base: string, name: string, purpose: string): Added {
  const sentence = `${purpose[0].toUpperCase()}${purpose.slice(1)}.`;
  const slug = name.toLowerCase();
  const real = readFileSync(join(ds, `docs/components/${base.toLowerCase()}.md`), "utf8")
    .replace(`${HEADER}\n\n`, "")
    .replace(new RegExp(`\\b${base}\\b`, "g"), name)
    .replace(/^(# .*\n\n).*\n/, `$1${sentence}\n`);
  const body = `${real.slice(0, real.indexOf("## Usage"))}## Usage

Use \`${name}\` only for ${purpose}. For anything else, use \`${base}\`.

## Do

- \`${slug}/scope\` Use \`${name}\` only for ${purpose}.
- \`${slug}/standalone\` Write its content so it makes sense out of context.

## Don't

- \`${slug}/not-general\` Don't use \`${name}\` where \`${base}\` fits.
- \`${slug}/no-style-props\` Don't pass \`style\` or \`className\`. \`${name}\` does not accept them.
`;
  return { name, summary: sentence, body, aliasOf: base };
}

function distractorDocs(ds: string, distractors: Distractors): Added[] {
  const unrelated = SYNTHETIC.map(([name, purpose]) => ({ name, summary: summary(purpose), body: doc(name, purpose) }));
  if (distractors === "unrelated") return unrelated;
  const lookalikes = Object.entries(LOOKALIKES).flatMap(([base, entries]) =>
    entries.map(([name, purpose]) => lookalikeDoc(ds, base, name, purpose)),
  );
  return [...lookalikes, ...unrelated];
}

function exportAliases(ds: string, added: Added[]): void {
  const lines = added
    .filter((entry) => entry.aliasOf)
    .map((entry) => `export { ${entry.aliasOf} as ${entry.name} } from "./components/${entry.aliasOf}/${entry.aliasOf}.js";\n`)
    .join("");
  for (const file of ["dist/index.js", "dist/index.d.ts"]) edit(join(ds, file), (text) => `${text}${lines}`);
}

function pad(workspace: string, size: number, distractors: Distractors): void {
  const ds = join(workspace, "node_modules/@acme/ds");
  const added = distractorDocs(ds, distractors).slice(0, size - 6);
  if (added.length === 0) return;

  for (const { name, body } of added) {
    writeFileSync(join(ds, `docs/components/${name.toLowerCase()}.md`), `${HEADER}\n\n${body}`);
  }
  exportAliases(ds, added);

  let names: string[] = [];
  edit(join(ds, "data/exports.json"), (text) => {
    const data = JSON.parse(text);
    data.exports.push(...added.map(({ name }) => ({ name, kind: "component" })));
    data.exports.sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
    names = data.exports.filter((entry: { kind: string }) => entry.kind === "component").map((entry: { name: string }) => entry.name);
    return `${JSON.stringify(data, null, 2)}\n`;
  });

  const bodies = names.map((name) => readFileSync(join(ds, `docs/components/${name.toLowerCase()}.md`), "utf8").replace(`${HEADER}\n\n`, ""));
  writeFileSync(join(ds, "docs/llms-components.txt"), `${HEADER}\n\n${bodies.join("\n")}`);

  edit(join(ds, "docs/llms.txt"), (text) => {
    const bullets = added.map((entry) => `- [${entry.name}](components/${entry.name.toLowerCase()}.md): ${entry.summary}`).join("\n");
    const listed = replaceOnce(text, "\n\n## Exports", `\n${bullets}\n\n## Exports`);
    return replaceOnce(listed, /- Components: .*/, `- Components: ${names.map((name) => `\`${name}\``).join(", ")}`);
  });

  edit(join(workspace, ".claude/skills/build-ui/references/components.md"), (text) => {
    const sections = added.map((entry) => `### ${entry.name}\n\n${entry.summary} Read its docs: \`ds docs get ${entry.name}\`\n\n`).join("");
    return replaceOnce(text, "### Other exports", `${sections}### Other exports`);
  });
}

function inlineDocs(workspace: string): void {
  const ds = join(workspace, "node_modules/@acme/ds");
  const docs = ["llms-components.txt", "llms-tokens.txt"].map((file) =>
    readFileSync(join(ds, "docs", file), "utf8").replace(`${HEADER}\n\n`, ""),
  );
  edit(join(workspace, "AGENTS.md"), (text) => {
    let block = replaceOnce(
      text,
      /1\. \*\*Read before you write\.\*\*[\s\S]*?(?=\n2\. )/,
      "1. **Read before you write.** The docs for every component and token are at the\n   end of this file. Do not rely on what you remember from other libraries.",
    );
    block = replaceOnce(
      block,
      /Read the skill for your task before you start:[\s\S]*?(?=### Commands)/,
      "Use `Stack` for layout and spacing. Never a `div` with flex, grid or gap.\n\n",
    );
    block = block.replace(/^\| `pnpm ds (docs get|docs search|tokens list)\b.*\n/gm, "");
    return `${block}\n${docs.join("\n")}`;
  });
  rmSync(join(workspace, ".claude/skills"), { recursive: true });
}

export function applySetup(workspace: string, setup: Setup, size: number, distractors: Distractors = "unrelated"): void {
  pad(workspace, size, distractors);
  if (setup === "upfront") inlineDocs(workspace);
}
