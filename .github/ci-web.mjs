import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function prepareWeb(
  build,
  {
    cwd = process.cwd(),
    sha = process.env.GITHUB_SHA,
    reuse = process.env.CI_WEB_BUILD === "true",
  } = {},
) {
  const directory = join(cwd, "apps/web/dist");
  const marker = join(directory, ".ci-build.json");
  const digest = () => {
    const hash = createHash("sha256");
    for (const file of readdirSync(directory, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((file) => file.isFile() && file.name !== ".ci-build.json")
      .map((file) =>
        join(file.parentPath, file.name)
          .slice(directory.length + 1)
          .replaceAll("\\", "/"),
      )
      .sort()) {
      hash.update(file);
      hash.update(readFileSync(join(directory, file)));
    }
    return hash.digest("hex");
  };
  if (reuse) {
    const metadata = JSON.parse(readFileSync(marker, "utf8"));
    if (
      !sha ||
      metadata.sha !== sha ||
      metadata.node !== process.versions.node.split(".")[0]
    )
      throw new Error("Web build identity does not match this checkout");
    if (metadata.digest !== digest())
      throw new Error("Web build contents changed");
    readFileSync(join(directory, "index.html"));
    console.log(`Reused Web build for ${sha}`);
  } else {
    build();
    if (sha)
      writeFileSync(
        marker,
        JSON.stringify({
          sha,
          node: process.versions.node.split(".")[0],
          digest: digest(),
        }),
      );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  prepareWeb(() =>
    execFileSync(
      process.execPath,
      [process.env.npm_execpath, "--filter", "@domos/web", "build"],
      {
        stdio: "inherit",
      },
    ),
  );
