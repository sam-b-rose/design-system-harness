import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { agentsBlock, BLOCK_BEGIN, DEFAULT_PROJECT_CONFIG, HOOK_COMMAND, init, MCP_SERVER_NAME } from "../packages/ds-cli/cli/lib/init";
import { fromRoot, PLAYGROUND_DIR } from "../scripts/repo";

const TEMP_DIR = fromRoot("tests/.tmp/init");

function read(path: string): string {
  return readFileSync(join(TEMP_DIR, path), "utf8");
}

function setup(files: Record<string, string> = {}): void {
  rmSync(TEMP_DIR, { recursive: true, force: true });
  mkdirSync(TEMP_DIR, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(TEMP_DIR, path, ".."), { recursive: true });
    writeFileSync(join(TEMP_DIR, path), text);
  }
}

test("init sets up a fresh repo with the rules, skills and hook", () => {
  setup();
  try {
    assert.ok(init(TEMP_DIR).ok);
    assert.equal(read("ds.config.ts"), DEFAULT_PROJECT_CONFIG);
    assert.equal(read("AGENTS.md"), `${agentsBlock()}\n`);
    assert.ok(existsSync(join(TEMP_DIR, ".claude/skills/build-ui/SKILL.md")));
    assert.ok(existsSync(join(TEMP_DIR, ".claude/skills/review-ui/SKILL.md")));
    assert.equal(JSON.parse(read(".claude/settings.json")).hooks.PostToolUse[0].hooks[0].command, HOOK_COMMAND);
    assert.ok(!existsSync(join(TEMP_DIR, ".mcp.json")));
  } finally {
    rmSync(TEMP_DIR, { recursive: true, force: true });
  }
});

test("the AGENTS.md block links to the skills where init copies them", () => {
  const links = [...agentsBlock().matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
  assert.deepEqual(links, [".claude/skills/build-ui/SKILL.md", ".claude/skills/review-ui/SKILL.md"]);
});

test("init keeps the consumer's own content and is safe to run again", () => {
  setup({
    "ds.config.ts": 'export default { include: ["app"] };\n',
    "AGENTS.md": "# Our app\n\nRun pnpm test before pushing.\n",
    ".claude/settings.json": JSON.stringify({ permissions: { allow: ["Bash(pnpm test)"] } }),
    ".mcp.json": JSON.stringify({ mcpServers: { other: { command: "other" } } }),
  });
  try {
    init(TEMP_DIR, { mcp: true });
    init(TEMP_DIR, { mcp: true });

    assert.equal(read("ds.config.ts"), 'export default { include: ["app"] };\n');

    const agents = read("AGENTS.md");
    assert.ok(agents.startsWith("# Our app\n\nRun pnpm test before pushing.\n\n"));
    assert.equal(agents.split(BLOCK_BEGIN).length, 2);

    const settings = JSON.parse(read(".claude/settings.json"));
    assert.deepEqual(settings.permissions, { allow: ["Bash(pnpm test)"] });
    assert.equal(settings.hooks.PostToolUse.length, 1);

    const mcp = JSON.parse(read(".mcp.json"));
    assert.deepEqual(Object.keys(mcp.mcpServers), ["other", MCP_SERVER_NAME]);
  } finally {
    rmSync(TEMP_DIR, { recursive: true, force: true });
  }
});

test("init refuses a directory that does not exist", () => {
  assert.equal(init(fromRoot("tests/.tmp/missing")).ok, false);
});

test("the playground is set up with the current ds init output", () => {
  setup();
  try {
    init(TEMP_DIR);
    const written = readdirSync(TEMP_DIR, { recursive: true, encoding: "utf8" }).filter((file) =>
      statSync(join(TEMP_DIR, file)).isFile(),
    );
    assert.ok(written.length > 0);
    for (const file of written) {
      const committed = fromRoot(PLAYGROUND_DIR, file);
      assert.ok(existsSync(committed), `${relative(fromRoot(), committed)} is missing. Run: pnpm ds init playground`);
      assert.equal(readFileSync(committed, "utf8"), read(file), `${file} is out of date. Run: pnpm ds init playground`);
    }
  } finally {
    rmSync(TEMP_DIR, { recursive: true, force: true });
  }
});
