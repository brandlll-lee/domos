import { createHash } from "node:crypto";
import { posix, win32 } from "node:path";
import type { Context } from "@earendil-works/chord/context";
import { getOrThrow } from "@earendil-works/pi-durable/env";
import { WorkError } from "./work/state.ts";
import type { WorkEnvironment } from "./workspace.ts";

const previewBytes = 1024 * 1024;
const entryLimit = 5000;
const generatedDirectories = [
  ".git",
  ".cache",
  ".next",
  ".nuxt",
  ".parcel-cache",
  ".pnpm-store",
  ".svelte-kit",
  ".turbo",
  ".vite",
  ".yarn",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "out",
  "target",
];

export type ProjectLocation = {
  scope: string;
  directory: string;
  computerId: string | null;
};
export type ProjectEntry = {
  name: string;
  path: string;
  kind: "file" | "directory";
};
export type ProjectListing = ProjectLocation & {
  path: string;
  entries: ProjectEntry[];
  next: number | null;
  truncated: boolean;
};
export type ProjectFile = ProjectLocation & {
  path: string;
  text: string;
  size: number;
  version: string;
  truncated: boolean;
};
export type ProjectListInput = {
  path?: string;
  query?: string;
  offset?: number;
  scope?: string;
};

export async function projectLocation(
  env: WorkEnvironment,
  computerId: string | null,
  expected: string | undefined,
  context: Context,
): Promise<ProjectLocation> {
  const directory = getOrThrow(
    await env.canonicalPath(await env.path("."), context),
  );
  const scope = JSON.stringify([computerId, env.id, directory]);
  if (expected !== undefined && scope !== expected)
    throw new WorkError("CONFLICT", "工作目录已改变。请重新打开项目文件。");
  return { scope, directory, computerId };
}

export async function projectPath(
  env: WorkEnvironment,
  location: ProjectLocation,
  input: string,
  context: Context,
) {
  const path = input.replaceAll("\\", "/");
  const parts = path.split("/").filter((part) => part && part !== ".");
  if (
    path.startsWith("/") ||
    parts.some(
      (part) => part === ".." || part.includes(":") || /[. ]$/.test(part),
    )
  )
    throw new WorkError("BAD_REQUEST", "文件路径不在当前工作目录内。");
  const paths = location.directory.startsWith("/") ? posix : win32;
  let current = location.directory;
  for (const part of parts) {
    current = paths.join(current, part);
    const info = getOrThrow(await env.fileInfo(current, context));
    if (info.kind === "symlink")
      throw new WorkError("BAD_REQUEST", "无法查看链接路径。");
  }
  const resolved = getOrThrow(
    await env.canonicalPath(await env.path(current), context),
  );
  const relative = paths.relative(location.directory, resolved);
  if (
    relative === ".." ||
    relative.startsWith(`..${paths.sep}`) ||
    paths.isAbsolute(relative)
  )
    throw new WorkError("BAD_REQUEST", "文件路径不在当前工作目录内。");
  return { absolute: resolved, relative: relative.replaceAll("\\", "/") };
}

export async function listProject(
  env: WorkEnvironment,
  location: ProjectLocation,
  input: ProjectListInput,
  context: Context,
): Promise<ProjectListing> {
  const path = await projectPath(env, location, input.path ?? "", context);
  const query = input.query?.trim().toLocaleLowerCase();
  let entries: ProjectEntry[];
  let truncated = false;
  if (query) {
    entries = [];
    const pending = [path.relative];
    const deadline = Date.now() + 5000;
    let scanned = 0;
    while (pending.length && scanned < entryLimit && Date.now() < deadline) {
      const directory = pending.shift() ?? "";
      const target = await projectPath(env, location, directory, context);
      const opened = await env.openDirReader(target.absolute, context);
      if (!opened.ok) {
        truncated = true;
        continue;
      }
      const reader = opened.value;
      let done = false;
      try {
        while (!done && scanned < entryLimit && Date.now() < deadline) {
          const page = getOrThrow(
            await reader.next(Math.min(200, entryLimit - scanned), context),
          );
          done = page.done;
          scanned += page.entries.length;
          for (const item of page.entries) {
            const relative = [directory, item.name].filter(Boolean).join("/");
            if (
              item.kind === "directory" &&
              !generatedDirectories.includes(item.name)
            )
              pending.push(relative);
            if (
              item.kind === "file" &&
              relative.toLocaleLowerCase().includes(query)
            )
              entries.push({ name: item.name, path: relative, kind: "file" });
          }
        }
        truncated ||= !done;
      } finally {
        await reader.close(context);
      }
    }
    truncated ||= pending.length > 0;
    entries.sort((a, b) => a.path.localeCompare(b.path));
    truncated ||= entries.length > 80;
    entries = entries.slice(0, 80);
  } else {
    const reader = getOrThrow(await env.openDirReader(path.absolute, context));
    const found: ProjectEntry[] = [];
    try {
      let done = false;
      let scanned = 0;
      while (!done && scanned <= entryLimit) {
        const page = getOrThrow(
          await reader.next(Math.min(200, entryLimit + 1 - scanned), context),
        );
        done = page.done;
        scanned += page.entries.length;
        for (const item of page.entries) {
          if (item.kind !== "file" && item.kind !== "directory") continue;
          found.push({
            name: item.name,
            path: [path.relative, item.name].filter(Boolean).join("/"),
            kind: item.kind,
          });
        }
      }
      truncated = !done || found.length > entryLimit;
    } finally {
      await reader.close(context);
    }
    found.sort(
      (a, b) =>
        Number(b.kind === "directory") - Number(a.kind === "directory") ||
        a.name.localeCompare(b.name),
    );
    entries = found.slice(0, entryLimit);
  }
  const offset = query ? 0 : (input.offset ?? 0);
  const next = !query && offset + 200 < entries.length ? offset + 200 : null;
  return {
    ...location,
    path: path.relative,
    entries: query ? entries : entries.slice(offset, offset + 200),
    next,
    truncated,
  };
}

export async function readProject(
  env: WorkEnvironment,
  location: ProjectLocation,
  input: string,
  context: Context,
): Promise<ProjectFile> {
  const path = await projectPath(env, location, input, context);
  const reader = getOrThrow(
    await env.openBinaryReader(path.absolute, { noFollow: true }, context),
  );
  try {
    const info = getOrThrow(await reader.info(context));
    const bytes = getOrThrow(await reader.read(0, previewBytes, context));
    const truncated = info.size > bytes.length;
    let text: string;
    try {
      if (bytes.includes(0)) throw new Error("Binary file");
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes, {
        stream: truncated,
      });
    } catch {
      throw new WorkError(
        "BAD_REQUEST",
        "此文件不是 UTF-8 文本，无法预览源码。",
      );
    }
    return {
      ...location,
      path: path.relative,
      text,
      size: info.size,
      truncated,
      version: `${info.mtimeMs}:${info.size}:${createHash("sha256").update(bytes).digest("hex")}`,
    };
  } finally {
    await reader.close(context);
  }
}
