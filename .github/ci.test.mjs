import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changedPaths, plan, report, scope, suites } from "./ci.mjs";

test("website changes run the website checks and retain other changed owners", () => {
  const selected = scope(["apps/site/src/page.tsx"]);
  assert.equal(selected.site, true);
  assert.equal(selected.full, false);
  assert.deepEqual(Object.keys(plan(selected)), ["check"]);
  assert.ok(
    plan(selected).check.some(
      (command) => command.join(" ") === "pnpm --filter @domos/site test",
    ),
  );
  assert.equal(
    scope(["apps/site/src/page.tsx", "apps/web/src/features/chat/messages.tsx"])
      .web,
    true,
  );
  assert.equal(scope(["packages/ui/src/web/button.tsx"]).site, true);
});

test("desktop changes retain their changed tests and file preview coverage", () => {
  for (const name of ["files", "notifications", "language", "identity"]) {
    const selected = scope([`apps/desktop/test/${name}.spec.ts`]);
    const commands = plan(selected, { platform: "win32" }).desktop;
    const matches = commands.flat().filter((arg) => arg === `${name}.spec.ts`);
    assert.equal(
      matches.length,
      1,
      `${name}: run the changed desktop test once`,
    );
    assert.equal(selected.package, name === "identity");
  }
  for (const path of [
    "apps/web/src/features/files/media.tsx",
    "packages/ui/src/web/attachment.tsx",
  ]) {
    const selected = scope([path]);
    assert.equal(selected.desktop, true, path);
    assert.ok(
      plan(selected, { platform: "win32" })
        .desktop.flat()
        .includes("files.spec.ts"),
      path,
    );
    assert.equal(selected.package, false, path);
  }
});

test("CI and business changes select only their owning checks", () => {
  const ci = plan(scope([".github/ci.mjs"]));
  assert.deepEqual(
    Object.keys(ci),
    ["check"],
    "CI changes must use the CI contract gate",
  );
  assert.ok(!JSON.stringify(ci).includes("typecheck"));
  assert.ok(ci.check.flat().includes(".github/release.test.mjs"));
  assert.deepEqual(plan(scope([".github/ci.mjs", "README.md"])), ci);
  for (const path of [
    "packages/agent/src/memory.ts",
    "apps/api/src/router.ts",
  ]) {
    const selected = scope([path]);
    assert.deepEqual(
      Object.keys(plan(selected)),
      ["check"],
      `${path}: business logic must not select GUI or platform jobs`,
    );
    assert.deepEqual(Object.keys(plan(scope([path, ".github/ci.test.mjs"]))), [
      "check",
    ]);
  }
  const runtime = scope(["packages/agent/src/runtime/index.ts"]);
  assert.deepEqual(Object.keys(plan(runtime)), ["check", "native"]);
  assert.deepEqual(runtime.native_os, ["ubuntu-latest"]);
  const harness = scope(["packages/agent/src/harness/process.ts"]);
  assert.deepEqual(Object.keys(plan(harness)), ["check", "native"]);
  assert.deepEqual(harness.native_os, [
    "ubuntu-latest",
    "windows-latest",
    "macos-latest",
  ]);
  const viewer = scope(["packages/agent/src/harness/desktop-view.mjs"]);
  assert.equal(viewer.web, true);
  assert.equal(viewer.desktop, false);
  assert.equal(viewer.input, true);
  assert.deepEqual(viewer.native_os, [
    "ubuntu-latest",
    "windows-latest",
    "macos-latest",
  ]);
  assert.equal(scope(["apps/desktop/src/main.ts"]).package, false);
  assert.equal(scope(["apps/desktop/build.mjs"]).package, true);
  assert.deepEqual(Object.keys(plan(scope([".github/sandbox.sh"]))), [
    "check",
    "sandbox",
  ]);
  assert.deepEqual(Object.keys(plan(scope([".github/ci-web.mjs"]))), [
    "check",
    "web",
    "desktop",
  ]);
  assert.deepEqual(
    Object.keys(plan(scope([".github/desktop-startup.test.mjs"]))),
    ["check", "desktop"],
  );
});

test("viewer input changes select their contracts without package or sandbox jobs", () => {
  const paths = [
    "packages/agent/src/harness/desktop-view.mjs",
    "packages/agent/src/harness/browser-view.mjs",
    "apps/web/src/features/computer/viewport.tsx",
    "apps/desktop/test/computer-input.spec.ts",
    "packages/agent/test/desktop-view.test.ts",
    "packages/agent/test/browser-view.test.ts",
    "apps/web/test/browser-takeover.spec.ts",
    ".github/ci.mjs",
    ".github/ci.test.mjs",
    ".github/verify.test.mjs",
    "docs/browser-use.md",
    "docs/computer-evals.md",
    "AGENTS.md",
  ];
  const selected = scope(paths);
  assert.equal(selected.viewer, true);
  assert.equal(selected.native, true);
  assert.equal(selected.input, true);
  for (const flag of ["package", "sandbox", "full"])
    assert.equal(selected[flag], false);
  for (const path of [
    "packages/agent/src/harness/process.ts",
    "packages/agent/src/computer/services.ts",
    "pnpm-lock.yaml",
    ".github/workflows/checks.yml",
  ])
    assert.notEqual(scope([...paths, path]).viewer, true);
  assert.notEqual(scope(paths, "Full validation requested").viewer, true);
});

test("connection page changes select connection and workspace checks", () => {
  const paths = [
    "apps/web/src/features/apps/center.tsx",
    "apps/web/src/features/chat/page.tsx",
    "apps/web/test/app-connections.spec.ts",
    "apps/web/test/drafts.spec.ts",
    "packages/agent/src/mcp/catalog.ts",
    "docs/decisions/0005-workspace-ui.md",
    ".github/ci.mjs",
    ".github/ci.test.mjs",
    ".github/workflows/checks.yml",
  ];
  const selected = scope(paths);
  assert.equal(selected.connections, true);
  for (const flag of ["native", "input", "package", "sandbox", "full"])
    assert.equal(selected[flag], false);
  for (const extra of [
    "packages/agent/src/mcp/service.ts",
    "apps/web/src/features/apps/connection-state.ts",
    "packages/ui/src/web/controls.tsx",
    "pnpm-lock.yaml",
  ])
    assert.notEqual(scope([...paths, extra]).connections, true);
  assert.notEqual(scope(paths, "Full validation requested").connections, true);
});

test("documentation avoids product jobs; UI keeps daily checks", () => {
  assert.equal(
    scope(["README.zh-CN.md", "docs/setup.md", "AGENTS.md"]).code,
    false,
  );
  assert.deepEqual(scope(["apps/web/src/features/chat/question.tsx"]), {
    code: true,
    site: true,
    web: true,
    desktop: false,
    native: false,
    native_os: ["ubuntu-latest"],
    input: false,
    package: false,
    sandbox: false,
    full: false,
    reason: "Affected source contracts",
    evals: false,
    onboarding: false,
  });
  assert.equal(scope(["packages/ui/src/web/chat.css"]).package, false);
  assert.equal(scope(["apps/desktop/src/setup.css"]).package, false);
});

test("evaluation changes select focused checks and retain broad checks for runtime changes", () => {
  const paths = [
    "packages/agent/src/evals/task-worker.ts",
    "apps/cli/src/eval-tasks.ts",
    ".github/ci.mjs",
    ".github/workflows/checks.yml",
    ".gitignore",
    "docs/task-evals.md",
  ];
  assert.equal(scope(paths).evals, true);
  for (const flag of ["native", "input", "package", "sandbox", "full"])
    assert.equal(scope(paths)[flag], false);
  for (const extra of [
    "packages/agent/src/runtime/index.ts",
    "pnpm-lock.yaml",
    "package.json",
    "apps/web/src/main.tsx",
    ".github/workflows/release.yml",
    "unknown.ts",
  ])
    assert.equal(scope([...paths, extra]).evals, false, extra);
  assert.equal(scope(paths, "Full validation requested").evals, false);
  const results = {
    check: { result: "success", outputs: { code: "true", evals: "true" } },
    native: { result: "skipped" },
    web: { result: "skipped" },
    desktop: { result: "skipped" },
    "computer-input": { result: "skipped" },
    sandbox: { result: "skipped" },
  };
  assert.equal(report(results).failed, false);
  assert.equal(
    report({
      ...results,
      check: { result: "failure", outputs: results.check.outputs },
    }).failed,
    true,
  );
});

test("platform and deployment changes select their regressions", () => {
  for (const path of [
    "packages/agent/src/computer/catalog.ts",
    "packages/agent/src/computer.ts",
  ]) {
    const selected = scope([path]);
    for (const flag of ["native", "input", "web"])
      assert.equal(selected[flag], true, `${path}: ${flag}`);
    assert.equal(selected.package, false, path);
    assert.equal(selected.sandbox, false, path);
  }
  assert.equal(scope(["deploy/restrict-computer-egress.sh"]).sandbox, true);
  assert.equal(scope(["apps/controller/src/index.ts"]).sandbox, true);
  assert.equal(scope(["packages/agent/src/work-environment.ts"]).sandbox, true);
  assert.equal(scope(["packages/agent/src/files.ts"]).sandbox, true);
  assert.equal(scope(["apps/desktop/src/preload.cjs"]).input, true);
  assert.equal(scope(["packages/ui/assets/icon.ico"]).package, true);
  assert.equal(scope(["apps/web/test/browser-takeover.spec.ts"]).input, true);
});

test("dependencies, shared configuration, unknown paths and full runs select all platforms", () => {
  for (const paths of [
    ["pnpm-lock.yaml"],
    ["packages/agent/package.json"],
    ["tsconfig.json"],
    [".github/workflows/unknown.yml"],
    ["new-package/source.ts"],
    [],
  ]) {
    const selected = scope(
      paths,
      paths.length === 0 ? "Full validation requested" : undefined,
    );
    for (const flag of [
      "code",
      "native",
      "input",
      "package",
      "sandbox",
      "full",
    ])
      assert.equal(selected[flag], true, `${paths}: ${flag}`);
    assert.match(selected.reason, /validation|configuration|Unmapped/);
  }
});

test("CI execution changes select their contracts and keep other changes broad", () => {
  const paths = [
    ".github/ci.mjs",
    ".github/verify.test.mjs",
    ".github/workflows/checks.yml",
    ".github/workflows/computer-input.yml",
    ".github/workflows/release.yml",
    "AGENTS.md",
    "docs/verification.md",
  ];
  const selected = scope(paths);
  assert.equal(selected.ci, true);
  assert.equal(selected.native, false);
  assert.equal(selected.input, false);
  assert.equal(selected.full, false);
  assert.match(selected.reason, /CI execution/);
  for (const extra of ["pnpm-lock.yaml", "unknown.ts", "apps/web/src/main.tsx"])
    assert.notEqual(scope([...paths, extra]).ci, true);
  assert.equal(scope(paths, "Manual full validation").full, true);
});

test("git diff includes additions, deletions and both sides of a rename", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "domos-ci-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd: directory, encoding: "utf8" });
  git("init", "--quiet");
  git("config", "user.name", "CI test");
  git("config", "user.email", "ci@example.invalid");
  for (const name of ["delete.ts", "old name.ts"])
    writeFileSync(join(directory, name), name);
  git("add", ".");
  git("commit", "--quiet", "-m", "fixture");
  const base = git("rev-parse", "HEAD").trim();
  renameSync(join(directory, "old name.ts"), join(directory, "new name.ts"));
  rmSync(join(directory, "delete.ts"));
  writeFileSync(join(directory, "added.ts"), "added");
  git("add", "-A");
  git("commit", "--quiet", "-m", "changes");
  assert.deepEqual(changedPaths(base, "HEAD", directory).sort(), [
    "added.ts",
    "delete.ts",
    "new name.ts",
    "old name.ts",
  ]);
});

test("native suites contain distinct existing tests; unit tests get the remainder", () => {
  const files = Object.values(suites).flat();
  assert.equal(new Set(files).size, files.length);
  for (const path of files) assert.ok(existsSync(path), path);
  assert.ok(!files.includes("apps/web/test/viewer-input.test.ts"));
});

test("result accepts scope omissions and rejects failed, cancelled or unexpectedly skipped jobs", () => {
  const results = {
    check: {
      result: "success",
      outputs: { code: "true", web: "true", desktop: "true", native: "true" },
    },
    native: { result: "success" },
    web: { result: "success" },
    desktop: { result: "success" },
    sandbox: { result: "skipped" },
    "computer-input": { result: "skipped" },
  };
  assert.equal(report(results).failed, false);
  assert.match(report(results).text, /Omitted by change scope/);
  for (const result of ["failure", "cancelled", "skipped"]) {
    assert.equal(report({ ...results, native: { result } }).failed, true);
  }
  assert.equal(
    report({ ...results, check: { result: "failure", outputs: {} } }).failed,
    true,
  );
});

test("onboarding selects its user flows and keeps runtime changes broad", () => {
  const paths = [
    "packages/ui/src/web/startup/startup-pages.tsx",
    "apps/desktop/src/setup.tsx",
    "apps/web/src/features/onboarding/root.tsx",
    "packages/ui/package.json",
    "pnpm-lock.yaml",
    ".github/ci.mjs",
    ".github/workflows/checks.yml",
    "docs/startup-onboarding.md",
  ];
  assert.equal(scope(paths).onboarding, true);
  for (const name of ["desktop", "runtime", "avatars"]) {
    const selected = scope([`apps/desktop/test/${name}.spec.ts`]);
    assert.equal(selected.onboarding, true);
    for (const flag of ["native", "input", "package", "sandbox", "full"])
      assert.equal(selected[flag], false);
  }
  for (const flag of ["native", "input", "package", "sandbox", "full"])
    assert.equal(scope(paths)[flag], false);
  for (const path of [
    "apps/desktop/src/main.ts",
    "packages/agent/src/runtime/index.ts",
    "package.json",
    "apps/api/src/app.ts",
  ])
    assert.equal(scope([...paths, path]).onboarding, false);
  assert.equal(scope(paths, "Full validation requested").onboarding, false);
});

test("chat activity changes select their workflows and retain broad checks for other owners", () => {
  const paths = [
    "apps/web/src/main.tsx",
    "apps/desktop/test/desktop.spec.ts",
    "apps/web/src/features/chat/activity-state.ts",
    "apps/web/src/features/chat/messages.tsx",
    "apps/web/src/features/chat/working-presence.tsx",
    "apps/web/src/features/chat/typing-dots.tsx",
    "apps/web/test/teams.spec.ts",
    "apps/web/test/work-state.test.ts",
    ".github/ci.mjs",
    ".github/ci.test.mjs",
    ".github/workflows/checks.yml",
    "docs/decisions/0005-workspace-ui.md",
  ];
  assert.equal(scope(paths).activity, true);
  for (const flag of ["native", "input", "package", "sandbox", "full"])
    assert.equal(scope(paths)[flag], false);
  for (const path of [
    "apps/web/src/features/chat/approvals.tsx",
    "apps/web/src/features/computer/view.tsx",
    "packages/agent/src/runtime/index.ts",
    "apps/desktop/src/main.ts",
    "pnpm-lock.yaml",
    "unknown.ts",
  ])
    assert.notEqual(scope([...paths, path]).activity, true, path);
  assert.notEqual(scope(paths, "Full validation requested").activity, true);
  assert.notEqual(scope(["apps/web/src/main.tsx"]).activity, true);
  assert.equal(
    scope([
      "apps/web/test/interactions.spec.ts",
      "apps/desktop/test/desktop.spec.ts",
    ]).activity,
    true,
  );
});

test("Work and computer management select their UI and desktop workflows", () => {
  assert.equal(scope(["apps/desktop/test/workspaces.spec.ts"]).work, true);
  assert.equal(scope(["apps/desktop/test/entry.mjs"]).work, true);
  const paths = [
    "apps/web/src/features/chat/work-timeline.tsx",
    "apps/web/src/features/chat/work-state.ts",
    "apps/web/src/features/shell/computer-connections.tsx",
    "apps/web/src/features/hosting/desktop.ts",
    "apps/desktop/src/main.ts",
    "apps/desktop/test/workspaces.spec.ts",
    "apps/desktop/test/desktop.spec.ts",
    ".github/ci.mjs",
    ".github/workflows/checks.yml",
  ];
  assert.equal(scope(paths).work, true);
  for (const flag of ["native", "input", "package", "sandbox", "full"])
    assert.equal(scope(paths)[flag], false);
  for (const path of [
    "packages/agent/src/runtime/index.ts",
    "apps/desktop/src/preload.cjs",
    "pnpm-lock.yaml",
    "unknown.ts",
  ])
    assert.notEqual(scope([...paths, path]).work, true);
  assert.notEqual(scope(paths, "Full validation requested").work, true);
});
