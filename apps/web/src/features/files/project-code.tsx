import type { ProjectFile } from "@domos/agent/files";
import { Button } from "@domos/ui/controls";
import { SearchField } from "@domos/ui/field";
import { InlineNotice } from "@domos/ui/message";
import { t } from "@domos/ui/use-locale";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProject } from "./project-context.tsx";
import { projectReference } from "./project-selection.ts";

export function ProjectCode({
  file,
  scroll,
  line,
  onScroll,
}: {
  file: ProjectFile;
  scroll: number;
  line?: number;
  onScroll: (scroll: number) => void;
}) {
  const project = useProject();
  const code = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const [html, setHtml] = useState<string>();
  const [selection, setSelection] =
    useState<ReturnType<typeof projectReference>>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [match, setMatch] = useState(0);
  const scrollTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(scrollTimer.current), []);
  const lineNumbers = useMemo(
    () =>
      file.text
        .split("\n")
        .map((_, index) => index + 1)
        .join("\n"),
    [file.text],
  );
  const matches = useMemo(
    () =>
      search
        ? Array.from(
            file.text.matchAll(
              new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
            ),
            (item) => item.index,
          )
        : [],
    [file.text, search],
  );
  useEffect(() => {
    let active = true;
    setHtml(undefined);
    if (file.size <= 200 * 1024)
      void import("./project-highlight.ts")
        .then((module) => module.highlightProject(file.path, file.text))
        .then((value) => {
          if (active) setHtml(value);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [file.path, file.text, file.size]);
  useEffect(() => {
    if (viewport.current)
      viewport.current.scrollTop = line ? (line - 1) * 22 : scroll;
  }, [line, scroll]);
  useEffect(() => {
    const change = () => {
      const selected = window.getSelection();
      const root = code.current;
      if (!selected?.rangeCount || !root) {
        setSelection(null);
        return;
      }
      const range = selected.getRangeAt(0);
      if (
        !root.contains(range.startContainer) ||
        !root.contains(range.endContainer)
      ) {
        setSelection(null);
        return;
      }
      const before = range.cloneRange();
      before.selectNodeContents(root);
      before.setEnd(range.startContainer, range.startOffset);
      const start = before.toString().length;
      try {
        setSelection(
          projectReference(file, start, start + range.toString().length),
        );
        setError("");
      } catch (cause) {
        setSelection(null);
        setError(
          cause instanceof Error ? t(cause.message) : t("无法引用所选代码。"),
        );
      }
    };
    document.addEventListener("selectionchange", change);
    return () => document.removeEventListener("selectionchange", change);
  }, [file]);
  const goToMatch = (index: number) => {
    if (!matches.length || !viewport.current) return;
    const next = (index + matches.length) % matches.length;
    setMatch(next);
    viewport.current.scrollTop = Math.max(
      0,
      (file.text.slice(0, matches[next]).split("\n").length - 3) * 22,
    );
  };
  return (
    <div className="project-source">
      <div className="project-find">
        <SearchField
          variant="quiet"
          value={search}
          onValueChange={(value) => {
            setSearch(value);
            setMatch(0);
          }}
          aria-label={t("在文件中查找")}
          placeholder={t("在文件中查找")}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              goToMatch(event.shiftKey ? match - 1 : match + 1);
            }
          }}
        />
        {search && (
          <>
            <span aria-live="polite">
              {matches.length ? match + 1 : 0}/{matches.length}
            </span>
            <Button
              variant="ghost"
              size="small"
              onClick={() => goToMatch(match + 1)}
            >
              {t("下一个")}
            </Button>
          </>
        )}
      </div>
      {file.truncated && (
        <InlineNotice>{t("文件较大，仅显示前 1 MiB。")}</InlineNotice>
      )}
      {error && <InlineNotice>{error}</InlineNotice>}
      <section
        className="project-source-scroll"
        ref={viewport}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users select and scroll the source.
        tabIndex={0}
        aria-label={file.path}
        onKeyDown={(event) => {
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "a" &&
            code.current
          ) {
            event.preventDefault();
            const range = document.createRange();
            range.selectNodeContents(code.current);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
          }
        }}
        onScroll={(event) => {
          const top = event.currentTarget.scrollTop;
          clearTimeout(scrollTimer.current);
          scrollTimer.current = setTimeout(() => onScroll(top), 150);
        }}
      >
        <pre className="project-code">
          <span className="project-line-numbers" aria-hidden="true">
            {lineNumbers}
          </span>
          {html === undefined ? (
            <code ref={code}>{file.text}</code>
          ) : (
            // biome-ignore lint/security/noDangerouslySetInnerHtml: Source text is escaped by highlight.js.
            <code ref={code} dangerouslySetInnerHTML={{ __html: html }} />
          )}
        </pre>
      </section>
      {selection && (
        <div
          className="project-selection"
          onPointerDown={(event) => event.preventDefault()}
        >
          <span>{selection.label}</span>
          <Button
            size="small"
            pending={saving}
            onClick={async () => {
              setSaving(true);
              try {
                if (await project?.reference(selection)) setSelection(null);
              } finally {
                setSaving(false);
              }
            }}
          >
            {t("引用到聊天")}
          </Button>
        </div>
      )}
    </div>
  );
}
