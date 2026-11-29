import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import system from "../packages/ds/harness.config";
import { exportNames } from "../packages/ds-cli/cli/lib/exports";
import { DESIGN_SYSTEM } from "../packages/ds-cli/cli/lib/paths";
import { fromRoot, PLAYGROUND_DIR } from "../scripts/repo";

const AGENTS_FILES = ["AGENTS.md", "packages/ds/templates/AGENTS.md"];
const read = (file: string) => readFileSync(fromRoot(file), "utf8");

for (const file of AGENTS_FILES) {
  test(`${file} stays under 60 lines`, () => {
    assert.ok(read(file).trimEnd().split("\n").length < 60);
  });

  test(`${file} states the completion rule`, () => {
    assert.match(read(file).replace(/\s+/g, " "), /A task is not complete until `ds check` passes\./);
  });
}

test("every link in AGENTS.md resolves to a file", () => {
  for (const [, target] of read("AGENTS.md").matchAll(/\]\(([^)#]+)\)/g)) {
    assert.ok(existsSync(fromRoot(target)), `${target} does not exist`);
  }
});

test("every known hallucination points at a real export and is not one itself", () => {
  const real = exportNames();
  for (const [name, replacement] of Object.entries(system.knownHallucinations)) {
    assert.ok(real.includes(replacement), `${replacement} is not exported by ${DESIGN_SYSTEM}`);
    assert.ok(!real.includes(name), `${name} is exported, so it is not a hallucination`);
  }
});

test("@acme/ds ships compiled output and agent-facing data, not its source", () => {
  const manifest = JSON.parse(read("packages/ds/package.json"));
  assert.ok(!manifest.files.includes("src"), "files must not include src");
  assert.doesNotMatch(JSON.stringify(manifest.exports), /src\//);
});

test("@acme/ds renders in plain Node, the way SSR frameworks load it", () => {
  const script = [
    `import { createElement } from "react";`,
    `import { renderToString } from "react-dom/server";`,
    `import { TextField } from "${DESIGN_SYSTEM}";`,
    `import.meta.resolve("${DESIGN_SYSTEM}/tokens.css");`,
    `console.log(renderToString(createElement(TextField, { label: "Email" })));`,
  ].join("\n");
  const html = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: fromRoot(PLAYGROUND_DIR),
    encoding: "utf8",
  });
  assert.match(html, /<label[^>]*>Email<\/label>/);
});

test("the playground installs the design system and the CLI like a consumer app", () => {
  const manifest = JSON.parse(read(`${PLAYGROUND_DIR}/package.json`));
  assert.equal(manifest.dependencies[DESIGN_SYSTEM], "workspace:*");
  assert.equal(manifest.devDependencies[`${DESIGN_SYSTEM}-cli`], "workspace:*");
  assert.equal(JSON.parse(read(`${PLAYGROUND_DIR}/tsconfig.json`)).compilerOptions.paths, undefined);
});
