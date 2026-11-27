import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fromRoot } from "../cli/lib/paths";

const PROJECT = fromRoot("tests/.tmp/project");

const files: Record<string, string> = {
  "ds.config.ts": 'export default { include: ["src"] };\n',
  "tsconfig.json": JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "Bundler",
      jsx: "react-jsx",
      strict: true,
      noEmit: true,
      allowImportingTsExtensions: true,
      skipLibCheck: true,
      paths: { "@ds": ["../../../packages/ds/src/index.ts"], "~/*": ["./src/*"] },
    },
  }),
  "src/lib/api.ts": "export function api(): void {}\n",
  "src/Login.tsx": [
    'import { Box } from "@ds";',
    'import { api } from "~/lib/api";',
    "",
    "export function Login() {",
    '  return <Box style={{ color: "#ff0000" }} onClick={() => api()} />;',
    "}",
    "",
  ].join("\n"),
  "scripts/seed.ts": 'export const color = "#ff0000";\n',
};

function ds(args: string[], input?: string) {
  return spawnSync(fromRoot("node_modules/.bin/tsx"), [fromRoot("cli/ds.ts"), ...args], {
    cwd: PROJECT,
    input,
    encoding: "utf8",
  });
}

test("ds check runs in another project with its own include, tsconfig and paths", () => {
  rmSync(PROJECT, { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(PROJECT, path, ".."), { recursive: true });
    writeFileSync(join(PROJECT, path), text);
  }
  try {
    const check = ds(["check"]);
    assert.equal(check.status, 1);
    assert.match(check.stdout, /^src\/Login\.tsx:1:10 {2}ds\/no-unknown-imports/m);
    assert.match(check.stdout, /^src\/Login\.tsx:5:\d+ {2}ds\/no-raw-values/m);
    assert.doesNotMatch(check.stdout, /TS2307|parse-error|scripts\/seed\.ts/);

    const payload = (path: string) => JSON.stringify({ tool_input: { file_path: join(PROJECT, path) } });
    const edited = ds(["hook"], payload("src/Login.tsx"));
    assert.equal(edited.status, 2);
    assert.match(edited.stderr, /src\/Login\.tsx:1:10/);
    const outside = ds(["hook"], payload("scripts/seed.ts"));
    assert.equal(outside.status, 0);
    assert.equal(outside.stderr, "");
  } finally {
    rmSync(PROJECT, { recursive: true, force: true });
  }
});
