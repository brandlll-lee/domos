import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { prepareRelease } from "./release.mjs";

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
  await prepareRelease(dir, manifest, version);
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
  assert.ok(workflow.jobs.images.needs.includes("checks"));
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
