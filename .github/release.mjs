import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

export function imageReference(repository, manifest) {
  if (!/^sha256:[a-f0-9]{64}$/.test(manifest.digest ?? ""))
    throw new Error("Published image digest is missing or invalid");
  return `${repository}@${manifest.digest}`;
}

export async function prepareRelease(directory, manifestPath, version) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.version !== version) throw new Error("Release versions differ");
  const files = (await readdir(directory))
    .filter(
      (name) =>
        /\.(exe|blockmap|yml)$/.test(name) && !name.startsWith("builder-"),
    )
    .sort();
  const channel = version.split("-")[1]?.split(".")[0] ?? "latest";
  if (
    !files.some((name) => name.endsWith(".exe")) ||
    !files.includes(`${channel}.yml`)
  )
    throw new Error("Installer or update metadata is missing");
  const hashes = new Map();
  for (const name of files) {
    const sha256 = createHash("sha256");
    const sha512 = createHash("sha512");
    for await (const chunk of createReadStream(join(directory, name))) {
      sha256.update(chunk);
      sha512.update(chunk);
    }
    hashes.set(name, {
      sha256: sha256.digest("hex"),
      sha512: sha512.digest("base64"),
      size: (await stat(join(directory, name))).size,
    });
  }
  const installers = new Set();
  for (const name of files.filter((file) => file.endsWith(".yml"))) {
    const info = parse(await readFile(join(directory, name), "utf8"));
    if (
      info.version !== version ||
      !Array.isArray(info.files) ||
      !info.files.length
    )
      throw new Error(`Invalid update metadata: ${name}`);
    for (const file of info.files) {
      if (
        typeof file.url !== "string" ||
        basename(file.url) !== file.url ||
        !file.url.endsWith(".exe")
      )
        throw new Error(`Invalid installer path: ${name}`);
      const actual = hashes.get(file.url);
      if (
        !actual ||
        actual.sha512 !== file.sha512 ||
        actual.size !== file.size ||
        !files.includes(`${file.url}.blockmap`)
      )
        throw new Error(`Installer does not match metadata: ${name}`);
      installers.add(file.url);
    }
    if (info.path !== info.files[0].url || info.sha512 !== info.files[0].sha512)
      throw new Error(`Installer does not match metadata: ${name}`);
  }
  if (files.some((name) => name.endsWith(".exe") && !installers.has(name)))
    throw new Error("Unreferenced installer in release directory");
  const release = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFile(join(directory, "release.json"), release);
  await writeFile(
    join(directory, "SHA256SUMS"),
    [...hashes].map(([name, value]) => `${value.sha256}  ${name}`).join("\n") +
      `\n${createHash("sha256").update(release).digest("hex")}  release.json\n`,
  );
  return files;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv[2] === "image") {
    console.log(imageReference(process.argv[3], JSON.parse(process.argv[4])));
  } else {
    const { version } = JSON.parse(
      await readFile(
        new URL("../apps/desktop/package.json", import.meta.url),
        "utf8",
      ),
    );
    await prepareRelease(process.argv[2], process.argv[3], version);
  }
}
