import assert from "node:assert/strict";
import { test } from "node:test";
import { scope } from "./ci.mjs";
import { dependencyChanges } from "./ci-dependencies.mjs";

const snapshot = () => ({
  manifests: {
    ".": { name: "domos", devDependencies: {} },
    "apps/web": {
      name: "web",
      dependencies: { ui: "workspace:*", syntax: "1" },
    },
    "packages/ui": { name: "ui", exports: { ".": "./index.ts" } },
    "packages/agent": { name: "agent", dependencies: { native: "1" } },
    "apps/desktop": {
      name: "desktop",
      dependencies: { agent: "workspace:*", ui: "workspace:*" },
    },
  },
  lock: {
    lockfileVersion: "9.0",
    importers: {
      ".": {},
      "apps/web": {
        dependencies: {
          ui: { version: "link:../../packages/ui" },
          syntax: { version: "1" },
        },
      },
      "packages/ui": {},
      "packages/agent": { dependencies: { native: { version: "1" } } },
      "apps/desktop": {
        dependencies: {
          agent: { version: "link:../../packages/agent" },
          ui: { version: "link:../../packages/ui" },
        },
      },
    },
    packages: { "syntax@1": {}, "native@1": {} },
    snapshots: { "syntax@1": {}, "native@1": {} },
  },
});

test("new workspaces select their consumers and removals require full validation", () => {
  const before = snapshot();
  const after = structuredClone(before);
  after.manifests["apps/site"] = {
    name: "site",
    dependencies: { ui: "workspace:*" },
  };
  after.lock.importers["apps/site"] = {
    dependencies: { ui: { version: "link:../../packages/ui" } },
  };
  const impact = dependencyChanges(before, after);
  assert.deepEqual(impact, [
    { owner: "apps/site", install: true, manifest: true },
  ]);
  const selected = scope(
    ["apps/site/package.json", "pnpm-lock.yaml"],
    undefined,
    impact,
  );
  assert.equal(selected.site, true);
  assert.equal(selected.package, false);
  assert.equal(selected.native, false);
  assert.throws(() => dependencyChanges(after, before), /Workspace membership/);
});

test("Web dependencies and UI exports reach consumers without selecting an installer", () => {
  const before = snapshot();
  const after = structuredClone(before);
  after.lock.packages["syntax@1"].resolution = { integrity: "changed" };
  let impact = dependencyChanges(before, after);
  let selected = scope(["pnpm-lock.yaml"], undefined, impact);
  assert.equal(selected.web, true);
  assert.equal(selected.package, false);
  assert.equal(selected.sandbox, false);
  after.manifests["packages/ui"].exports["./locale"] = "./locale.ts";
  impact = dependencyChanges(before, after);
  selected = scope(
    ["pnpm-lock.yaml", "packages/ui/package.json"],
    undefined,
    impact,
  );
  assert.equal(selected.desktop, true);
  assert.equal(selected.package, false);
  assert.equal(selected.full, false);
});

test("transitive native dependencies and installer settings retain packaging checks", () => {
  const before = snapshot();
  before.lock.snapshots["native@1"].dependencies = { nested: "2" };
  before.lock.snapshots["nested@2"] = {};
  before.lock.packages["nested@2"] = {};
  const after = structuredClone(before);
  after.lock.packages["nested@2"].resolution = { integrity: "changed" };
  let selected = scope(
    ["pnpm-lock.yaml"],
    undefined,
    dependencyChanges(before, after),
  );
  assert.equal(selected.package, true);
  assert.equal(selected.native, true);
  assert.equal(selected.desktop, true);
  after.manifests["apps/desktop"].build = { asar: true };
  selected = scope(
    ["apps/desktop/package.json"],
    undefined,
    dependencyChanges(before, after),
  );
  assert.equal(selected.package, true);
});

test("unattributed lock changes and shared install settings require full validation", () => {
  const before = snapshot();
  const after = structuredClone(before);
  after.lock.packages["unknown@1"] = {};
  assert.throws(() => dependencyChanges(before, after), /Unattributed/);
  delete after.lock.packages["unknown@1"];
  after.lock.settings = { autoInstallPeers: false };
  assert.throws(() => dependencyChanges(before, after), /Shared/);
  assert.equal(scope(["pnpm-lock.yaml"]).full, true);
});

test("shared development tools keep installer selection explicit", () => {
  const selected = scope(["package.json"], undefined, [
    { owner: ".", install: false, manifest: true },
  ]);
  assert.equal(selected.package, false);
  assert.equal(selected.native, true);
  assert.equal(selected.web, true);
});
