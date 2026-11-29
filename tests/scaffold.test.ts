import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { test } from "node:test";
import { resolveTargets, runCheck } from "../packages/ds-cli/checks";
import { fromRoot } from "../scripts/repo";
import { listTemplates, nameParts, scaffold } from "../packages/ds-cli/cli/lib/scaffold";

const TEMP_DIR = "tests/.tmp/scaffold";

test("component names are PascalCase and end with the template kind", () => {
  assert.deepEqual(nameParts("form", "login"), { componentName: "LoginForm", title: "Login" });
  assert.deepEqual(nameParts("form", "LoginForm"), { componentName: "LoginForm", title: "Login" });
  assert.deepEqual(nameParts("page", "user-settings"), { componentName: "UserSettingsPage", title: "User settings" });
});

test("every template scaffolds a file that passes ds check, and never overwrites", async () => {
  rmSync(fromRoot(TEMP_DIR), { recursive: true, force: true });
  try {
    for (const kind of listTemplates()) {
      assert.ok(scaffold(kind, "sample", TEMP_DIR).ok);
      assert.equal(scaffold(kind, "sample", TEMP_DIR).ok, false);
    }
    const { files } = resolveTargets([TEMP_DIR]);
    assert.equal(files.length, listTemplates().length);
    assert.deepEqual(await runCheck(files), []);
  } finally {
    rmSync(fromRoot(TEMP_DIR), { recursive: true, force: true });
  }
  assert.ok(!existsSync(fromRoot(TEMP_DIR)));
});

test("unknown template kinds and missing names are rejected", () => {
  assert.equal(scaffold("widget", "sample", TEMP_DIR).ok, false);
  assert.equal(scaffold("page", undefined, TEMP_DIR).ok, false);
});
