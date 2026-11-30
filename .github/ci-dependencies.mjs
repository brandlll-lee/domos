import { execFileSync } from "node:child_process";
import { isDeepStrictEqual as equal } from "node:util";

const groups = ["dependencies", "optionalDependencies", "devDependencies"];
const production = groups.slice(0, 2);
const entries = (value, fields) =>
  fields.flatMap((field) => Object.entries(value?.[field] ?? {}));

function graph(lock, importer, fields) {
  const found = new Map();
  const pending = entries(lock.importers[importer], fields).map(
    ([name, ref]) => [name, ref.version],
  );
  while (pending.length) {
    const [name, ref] = pending.pop();
    if (ref.startsWith("link:")) continue;
    const key = ref.startsWith("npm:") ? ref.slice(4) : `${name}@${ref}`;
    if (found.has(`snapshot:${key}`)) continue;
    const base = key.split("(")[0];
    if (!lock.snapshots?.[key] || !lock.packages?.[base])
      throw new Error(`Unresolved dependency: ${key}`);
    found.set(`snapshot:${key}`, lock.snapshots[key]);
    found.set(`package:${base}`, lock.packages[base]);
    pending.push(...entries(lock.snapshots[key], production));
  }
  return found;
}

export function dependencyChanges(before, after) {
  for (const field of ["engines", "packageManager", "pnpm"])
    if (!equal(before.manifests["."]?.[field], after.manifests["."]?.[field]))
      throw new Error(`Shared installation configuration changed: ${field}`);
  const metadata = (lock) =>
    Object.fromEntries(
      Object.entries(lock).filter(
        ([key]) => !["importers", "packages", "snapshots"].includes(key),
      ),
    );
  if (!equal(metadata(before.lock), metadata(after.lock)))
    throw new Error("Shared lockfile settings changed");
  const affected = new Map();
  const covered = new Set();
  const owners = new Set([
    ...Object.keys(before.manifests),
    ...Object.keys(after.manifests),
  ]);
  for (const owner of owners) {
    const graphs = [before, after].map(({ lock }) =>
      graph(lock, owner, groups),
    );
    for (const graph of graphs)
      for (const key of graph.keys()) covered.add(key);
    const previous = before.manifests[owner];
    const current = after.manifests[owner];
    if (!previous || !current)
      throw new Error(`Workspace membership changed: ${owner}`);
    if (
      equal(previous, current) &&
      equal(before.lock.importers[owner], after.lock.importers[owner]) &&
      equal(graphs[0], graphs[1])
    )
      continue;
    const install =
      !equal(entries(previous, production), entries(current, production)) ||
      !equal(
        graph(before.lock, owner, production),
        graph(after.lock, owner, production),
      );
    affected.set(owner, { install, manifest: !equal(previous, current) });
  }
  for (const [section, prefix] of [
    ["packages", "package"],
    ["snapshots", "snapshot"],
  ]) {
    for (const key of new Set([
      ...Object.keys(before.lock[section] ?? {}),
      ...Object.keys(after.lock[section] ?? {}),
    ])) {
      if (
        !equal(before.lock[section]?.[key], after.lock[section]?.[key]) &&
        !covered.has(`${prefix}:${key}`)
      )
        throw new Error(`Unattributed lockfile change: ${key}`);
    }
  }
  let size;
  do {
    size = JSON.stringify([...affected]);
    for (const { manifests } of [before, after]) {
      const names = new Map(
        Object.entries(manifests).map(([dir, manifest]) => [
          manifest.name,
          dir,
        ]),
      );
      for (const [owner, manifest] of Object.entries(manifests)) {
        for (const [name] of entries(manifest, groups)) {
          const dependency = affected.get(names.get(name));
          if (!dependency) continue;
          const install =
            dependency.install &&
            entries(manifest, production).some(([entry]) => entry === name);
          affected.set(owner, {
            ...affected.get(owner),
            install: affected.get(owner)?.install || install,
          });
        }
      }
    }
  } while (size !== JSON.stringify([...affected]));
  return [...affected].map(([owner, change]) => ({ owner, ...change }));
}

export async function readDependencyChanges(base, head, cwd) {
  const { parse } = await import("yaml");
  const git = (...args) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
  const read = (ref) => {
    const lock = parse(git("show", `${ref}:pnpm-lock.yaml`));
    const manifests = Object.fromEntries(
      Object.keys(lock.importers).map((dir) => [
        dir,
        JSON.parse(
          git("show", `${ref}:${dir === "." ? "" : `${dir}/`}package.json`),
        ),
      ]),
    );
    return { lock, manifests };
  };
  return dependencyChanges(read(base), read(head));
}
