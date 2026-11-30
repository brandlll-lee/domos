import type { ProjectFile } from "@domos/agent/files";
import { WORK_TEXT_LENGTH } from "@domos/agent/work/limits";

export function projectReference(
  file: ProjectFile,
  anchor: number,
  focus: number,
) {
  const start = Math.max(0, Math.min(anchor, focus));
  const end = Math.min(file.text.length, Math.max(anchor, focus));
  if (start >= end) return null;
  const position = (offset: number) => {
    const before = file.text.slice(0, offset);
    return `${before.split("\n").length}:${offset - before.lastIndexOf("\n")}`;
  };
  const label = `${file.path}:${position(start)}–${position(end)}`;
  const selected = file.text.slice(start, end);
  const fence = "`".repeat(
    Math.max(
      3,
      ...Array.from(selected.matchAll(/`+/g), (match) => match[0].length + 1),
    ),
  );
  const text = `${label}\n${JSON.stringify({ computerId: file.computerId, directory: file.directory })}\n${fence}\n${selected}\n${fence}`;
  if (text.length > WORK_TEXT_LENGTH)
    throw new Error("所选代码过长。请缩小选择范围。");
  return { label, text };
}

export function projectLink(href: string) {
  if (
    /^[a-z][\w+.-]*:/i.test(href) &&
    !href.startsWith("file:") &&
    !/^[a-z]:[/\\]/i.test(href)
  )
    return null;
  if (href.startsWith("//") || href.startsWith("#")) return null;
  const match = /^(.*?)(?:#L(\d+)(?:-L?\d+)?|:(\d+)(?::\d+)?)?$/.exec(href);
  if (!match?.[1]) return null;
  try {
    const path = decodeURIComponent(match[1])
      .replace(/^file:\/\//, "")
      .replace(/^\/([a-z]:\/)/i, "$1");
    if (!/[/.\\]/.test(path)) return null;
    return { path, line: Number(match[2] ?? match[3] ?? 1) };
  } catch {
    return null;
  }
}
