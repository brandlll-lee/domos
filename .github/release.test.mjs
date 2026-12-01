import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { imageReference, prepareRelease } from "./release.mjs";

test("release image references use the published manifest digest", () => {
  const repository = "ghcr.io/owner/app-service";
  const digest = `sha256:${"a".repeat(64)}`;
  assert.equal(
    imageReference(repository, { digest }),
    `${repository}@${digest}`,
  );
  assert.throws(() => imageReference(repository, {}), /digest/);
  assert.throws(
    () => imageReference(repository, { digest: "local:tag" }),
    /digest/,
  );
});

test("packaging resolves the update channel for each release type", async () => {
  const require = createRequire(
    new URL("../apps/desktop/package.json", import.meta.url),
  );
  const builder = createRequire(
    require.resolve("electron-builder/package.json"),
  );
  const { getPublishConfigs } = builder(
    "app-builder-lib/out/publish/PublishManager.js",
  );
  const { expandMacro } = builder("app-builder-lib/out/util/macroExpander.js");
  const { build: config } = JSON.parse(
    await readFile(
      new URL("../apps/desktop/package.json", import.meta.url),
      "utf8",
    ),
  );
  for (const channel of ["alpha", "beta", null]) {
    const appInfo = { channel };
    const [publish] = await getPublishConfigs(
      {
        config,
        platformSpecificBuildOptions: {},
        info: { config, appInfo },
        expandMacro: (value) => expandMacro(value, "x64", appInfo),
      },
      undefined,
      1,
      true,
    );
    assert.equal(publish.channel, channel ?? "latest");
  }
});

test("release assets must match both version and installer integrity", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "domos-release-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const version = "0.1.0-alpha.1";
  const bytes = Buffer.from("installer fixture");
  const manifest = join(dir, "input.json");
  await writeFile(manifest, JSON.stringify({ version }));
  await writeFile(join(dir, "Domos.exe"), bytes);
  await writeFile(join(dir, "Domos.exe.blockmap"), "blockmap fixture");
  const metadata = {
    version,
    path: "Domos.exe",
    sha512: createHash("sha512").update(bytes).digest("base64"),
    files: [
      {
        url: "Domos.exe",
        size: bytes.length,
        sha512: createHash("sha512").update(bytes).digest("base64"),
      },
    ],
  };
  for (const name of ["alpha.yml", "latest.yml"])
    await writeFile(join(dir, name), stringify(metadata));
  await writeFile(join(dir, "builder-debug.yml"), "build diagnostics");
  await prepareRelease(dir, manifest, version);
  assert.doesNotMatch(
    await readFile(join(dir, "SHA256SUMS"), "utf8"),
    /builder-debug/,
  );
  assert.match(
    await readFile(join(dir, "SHA256SUMS"), "utf8"),
    /[a-f0-9]{64} {2}Domos.exe/,
  );
  await assert.rejects(
    prepareRelease(dir, manifest, "0.1.0"),
    /versions differ/,
  );
  await writeFile(join(dir, "Domos.exe"), "damaged");
  await assert.rejects(
    prepareRelease(dir, manifest, version),
    /does not match/,
  );
  await writeFile(join(dir, "Domos.exe"), bytes);
  await writeFile(join(dir, "Old.exe"), bytes);
  await assert.rejects(prepareRelease(dir, manifest, version), /Unreferenced/);
  await rm(join(dir, "Old.exe"));
  metadata.path = "Old.exe";
  await writeFile(join(dir, "alpha.yml"), stringify(metadata));
  await assert.rejects(
    prepareRelease(dir, manifest, version),
    /does not match/,
  );
  metadata.path = "Domos.exe";
  metadata.files[0].url = "../Domos.exe";
  await writeFile(join(dir, "alpha.yml"), stringify(metadata));
  await assert.rejects(
    prepareRelease(dir, manifest, version),
    /Invalid installer path/,
  );
});

test("release workflow prepares only Windows desktop assets and reuses the checked commit", async () => {
  const workflow = parse(
    await readFile(new URL("workflows/release.yml", import.meta.url), "utf8"),
  );
  assert.equal(workflow.jobs.desktop["runs-on"], "windows-latest");
  assert.equal(
    workflow.jobs.desktop.steps.find(
      (step) => step.name === "Build matched desktop",
    )?.run,
    "pnpm --filter @domos/desktop build ../../release-manifest/release.json",
  );
  assert.ok(workflow.jobs.images.needs.includes("checks"));
  const imageSteps = workflow.jobs.images.steps;
  assert.ok(
    imageSteps.some((step) =>
      step.run?.includes("node .github/release.mjs image"),
    ),
  );
  const dockerSetup = imageSteps.findIndex((step) =>
    step.uses?.startsWith("docker/setup-docker-action@"),
  );
  assert.ok(dockerSetup >= 0);
  assert.equal(
    JSON.parse(imageSteps[dockerSetup].with["daemon-config"]).features[
      "containerd-snapshotter"
    ],
    true,
  );
  assert.ok(
    dockerSetup <
      imageSteps.findIndex(
        (step) => step.name === "Build and test release images",
      ),
  );
  assert.ok(
    workflow.jobs.desktop.steps.some((step) =>
      step.run?.includes("--win --x64"),
    ),
  );
  assert.ok(
    workflow.jobs.draft.steps.some((step) =>
      step.run?.includes("--draft --prerelease"),
    ),
  );
  const checks = parse(
    await readFile(new URL("workflows/checks.yml", import.meta.url), "utf8"),
  );
  assert.equal(checks.on.push.tags, undefined);
});
