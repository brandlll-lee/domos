import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prepareWeb } from "./ci-web.mjs";

test("shared Web builds require the same commit and intact contents", () => {
  const cwd = mkdtempSync(join(tmpdir(), "domos-web-build-"));
  try {
    const build = () => {
      mkdirSync(join(cwd, "apps/web/dist"), { recursive: true });
      writeFileSync(join(cwd, "apps/web/dist/index.html"), "built");
    };
    prepareWeb(build, { cwd, sha: "commit-a" });
    const unexpected = () => assert.fail("Shared build must be reused");
    prepareWeb(unexpected, { cwd, sha: "commit-a", reuse: true });
    assert.throws(
      () => prepareWeb(unexpected, { cwd, sha: "commit-b", reuse: true }),
      /identity/,
    );
    writeFileSync(join(cwd, "apps/web/dist/index.html"), "changed");
    assert.throws(
      () => prepareWeb(unexpected, { cwd, sha: "commit-a", reuse: true }),
      /contents/,
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
