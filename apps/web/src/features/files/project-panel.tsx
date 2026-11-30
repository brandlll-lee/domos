import type {
  ProjectEntry,
  ProjectFile,
  ProjectListing,
} from "@domos/agent/files";
import { Button } from "@domos/ui/controls";
import { SearchField } from "@domos/ui/field";
import { Loading } from "@domos/ui/loading";
import { InlineNotice } from "@domos/ui/message";
import { t, useLocale } from "@domos/ui/use-locale";
import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { FileCodeIcon } from "@phosphor-icons/react/dist/csr/FileCode";
import { FolderIcon } from "@phosphor-icons/react/dist/csr/Folder";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { client } from "../../client.ts";
import { ProjectCode } from "./project-code.tsx";
import { useProject } from "./project-context.tsx";
import "./project.css";

export function ProjectPanel({
  botId,
  binding,
}: {
  botId: number;
  binding: number;
}) {
  useLocale();
  const project = useProject();
  const update = project?.update;
  const saved = project?.state.botId === botId ? project.state : {};
  const [root, setRoot] = useState<ProjectListing>();
  const [directories, setDirectories] = useState(
    new Map<string, ProjectListing>(),
  );
  const [results, setResults] = useState<ProjectListing>();
  const [file, setFile] = useState<ProjectFile>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [changed, setChanged] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const requests = useRef(new Map<string, AbortController>());
  const state = useRef(saved);
  state.current = saved;
  const report = useCallback(
    (cause: unknown) =>
      setError(
        cause instanceof Error ? t(cause.message) : t("无法读取项目文件。"),
      ),
    [],
  );
  const request = useCallback((key: string) => {
    requests.current.get(key)?.abort();
    const controller = new AbortController();
    requests.current.set(key, controller);
    return controller;
  }, []);
  useEffect(() => {
    const controller = request(`root:${refresh}`);
    setError("");
    setDirectories(new Map());
    void client.files
      .projectList({ botId }, { signal: controller.signal })
      .then((listing) => {
        if (controller.signal.aborted) return;
        setRoot(listing);
        setDirectories(new Map([["", listing]]));
        update?.({
          botId,
          scope: listing.scope,
          binding,
          ...(state.current.scope &&
          (state.current.scope !== listing.scope ||
            state.current.binding !== binding)
            ? { path: undefined, expanded: [], query: "", scroll: 0 }
            : {}),
        });
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setRoot(undefined);
          setFile(undefined);
          report(cause);
        }
      });
    return () => {
      for (const controller of requests.current.values()) controller.abort();
      requests.current.clear();
    };
  }, [botId, binding, refresh, request, report, update]);
  const loadDirectory = useCallback(
    async (path: string, offset = 0) => {
      if (!root) return;
      const controller = request(`directory:${path}`);
      try {
        const listing = await client.files.projectList(
          { botId, path, offset, scope: root.scope },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setDirectories((previous) => {
          const next = new Map(previous);
          next.set(path, {
            ...listing,
            entries: offset
              ? [...(next.get(path)?.entries ?? []), ...listing.entries]
              : listing.entries,
          });
          let count = [...next.values()].reduce(
            (total, item) => total + item.entries.length,
            0,
          );
          for (const [key, value] of next) {
            if (count <= 5000) break;
            if (key && !state.current.expanded?.includes(key)) {
              next.delete(key);
              count -= value.entries.length;
            }
          }
          if (count > 5000) {
            const current = next.get(path);
            if (current)
              next.set(path, {
                ...current,
                entries: current.entries.slice(
                  0,
                  Math.max(0, current.entries.length - (count - 5000)),
                ),
                next: null,
                truncated: true,
              });
          }
          return next;
        });
      } catch (cause) {
        if (!controller.signal.aborted) report(cause);
      } finally {
        if (requests.current.get(`directory:${path}`) === controller)
          requests.current.delete(`directory:${path}`);
      }
    },
    [root, botId, request, report],
  );
  const selectedPath = saved.path?.replaceAll("\\", "/") ?? "";
  const prefix = `${root?.directory.replaceAll("\\", "/")}/`;
  const watchedPath = (
    root?.directory.match(/^[a-z]:/i)
      ? selectedPath.toLowerCase().startsWith(prefix.toLowerCase())
      : selectedPath.startsWith(prefix)
  )
    ? selectedPath.slice(prefix.length)
    : selectedPath;
  const watchedDirectories = (saved.expanded ?? []).join("\n");
  useEffect(() => {
    if (!root) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      try {
        if (watchedPath) {
          const selection = window.getSelection();
          if (
            selection &&
            !selection.isCollapsed &&
            selection.anchorNode?.parentElement?.closest(".project-code")
          )
            setChanged(true);
          else {
            const next = await client.files.projectRead(
              { botId, path: watchedPath, scope: root.scope },
              { signal: controller.signal },
            );
            if (!controller.signal.aborted)
              setFile((current) =>
                current?.version === next.version ? current : next,
              );
          }
        }
        if (!controller.signal.aborted) {
          for (const path of ["", ...(state.current.expanded ?? [])])
            await loadDirectory(path);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setFile(undefined);
          report(cause);
        }
      }
    };
    void (async () => {
      try {
        const events = await client.files.projectChanges(
          {
            botId,
            scope: root.scope,
            paths: [
              ...new Set([
                "",
                ...watchedDirectories.split("\n").filter(Boolean),
                ...(watchedPath ? [watchedPath] : []),
              ]),
            ],
          },
          { signal: controller.signal },
        );
        let initial = true;
        for await (const event of events) {
          if (!event.ready) break;
          if (initial) {
            initial = false;
            continue;
          }
          clearTimeout(timer);
          timer = setTimeout(() => void read(), 100);
        }
      } catch {
        if (!controller.signal.aborted) setChanged(true);
      }
    })();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [root, botId, watchedPath, watchedDirectories, loadDirectory, report]);
  const loadExpanded = useEffectEvent((paths: string[]) => {
    for (const path of paths)
      if (!directories.has(path)) void loadDirectory(path);
  });
  useEffect(() => {
    if (!root) return;
    loadExpanded(saved.expanded ?? []);
  }, [root, saved.expanded]);
  useEffect(() => {
    setResults(undefined);
    if (!root || !saved.query?.trim()) return;
    const controller = request("search");
    const timer = setTimeout(() => {
      void client.files
        .projectList(
          { botId, query: saved.query, scope: root.scope },
          { signal: controller.signal },
        )
        .then((listing) => {
          if (!controller.signal.aborted) setResults(listing);
        })
        .catch((cause) => {
          if (!controller.signal.aborted) report(cause);
        });
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [root, botId, saved.query, request, report]);
  useEffect(() => {
    setFile((current) =>
      current?.path === saved.path && current?.scope === root?.scope
        ? current
        : undefined,
    );
    setChanged(false);
    if (!root || !saved.path) return;
    const controller = request("file");
    setLoading(true);
    setError("");
    void client.files
      .projectRead(
        { botId, path: watchedPath, scope: root.scope },
        { signal: controller.signal },
      )
      .then((value) => {
        if (!controller.signal.aborted) setFile(value);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setFile(undefined);
          report(cause);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [root, botId, saved.path, watchedPath, request, report]);
  const toggle = (entry: ProjectEntry) => {
    if (entry.kind === "file") {
      project?.update({ botId, path: entry.path, scroll: 0, line: undefined });
      return;
    }
    const expanded = saved.expanded ?? [];
    project?.update({
      expanded: expanded.includes(entry.path)
        ? expanded.filter((path) => path !== entry.path)
        : [...expanded, entry.path],
    });
    if (!directories.has(entry.path)) void loadDirectory(entry.path);
  };
  const renderEntries = (listing: ProjectListing, depth = 0) => (
    <>
      {listing.entries.map((entry) => (
        <div key={entry.path}>
          <button
            type="button"
            aria-expanded={
              entry.kind === "directory"
                ? (saved.expanded?.includes(entry.path) ?? false)
                : undefined
            }
            aria-current={watchedPath === entry.path ? "true" : undefined}
            className="project-entry"
            data-selected={watchedPath === entry.path || undefined}
            style={{ paddingLeft: 8 + depth * 12 }}
            onClick={() => toggle(entry)}
            title={entry.path}
            onKeyDown={(event) => {
              if (
                event.key === "ArrowRight" &&
                entry.kind === "directory" &&
                !saved.expanded?.includes(entry.path)
              ) {
                event.preventDefault();
                toggle(entry);
              }
              if (
                event.key === "ArrowLeft" &&
                saved.expanded?.includes(entry.path)
              ) {
                event.preventDefault();
                toggle(entry);
              }
            }}
          >
            <CaretRightIcon
              className="project-caret"
              data-open={saved.expanded?.includes(entry.path)}
              data-folder={entry.kind === "directory"}
            />
            {entry.kind === "directory" ? <FolderIcon /> : <FileCodeIcon />}
            <span>{entry.name}</span>
          </button>
          {entry.kind === "directory" &&
            saved.expanded?.includes(entry.path) && (
              <div>
                {directories.has(entry.path) ? (
                  renderEntries(
                    directories.get(entry.path) as ProjectListing,
                    depth + 1,
                  )
                ) : (
                  <Loading label={t("正在读取文件")} />
                )}
              </div>
            )}
        </div>
      ))}
      {listing.next !== null && (
        <Button
          variant="ghost"
          size="small"
          onClick={() => void loadDirectory(listing.path, listing.next ?? 0)}
        >
          {t("加载更多")}
        </Button>
      )}
      {listing.truncated && (
        <InlineNotice>{t("已达到显示上限，部分文件未列出。")}</InlineNotice>
      )}
    </>
  );
  return (
    <section
      className="project-panel"
      aria-label={t("项目文件")}
      data-preview={Boolean(saved.path)}
    >
      <div className="project-toolbar">
        <span title={root?.directory}>
          {root?.directory.split(/[/\\]/).filter(Boolean).pop() ??
            t("项目文件")}
        </span>
        <Button
          variant="ghost"
          size="icon-small"
          aria-label={t("刷新项目文件")}
          onClick={() => setRefresh((value) => value + 1)}
        >
          <ArrowClockwiseIcon />
        </Button>
      </div>
      {error && <InlineNotice>{error}</InlineNotice>}
      {changed && (
        <InlineNotice>
          {t("文件已更新或连接中断。可刷新查看最新内容。")}
        </InlineNotice>
      )}
      <div className="project-layout">
        <div className="project-explorer">
          <SearchField
            variant="quiet"
            value={saved.query ?? ""}
            onValueChange={(query) => project?.update({ query })}
            placeholder={t("搜索文件")}
            aria-label={t("搜索项目文件")}
          />
          <nav className="project-tree" aria-label={t("项目目录")}>
            {saved.query?.trim() ? (
              results ? (
                results.entries.length ? (
                  renderEntries(results)
                ) : (
                  <p className="project-empty">{t("没有匹配的文件")}</p>
                )
              ) : (
                <Loading label={t("正在搜索")} />
              )
            ) : root ? (
              root.entries.length ? (
                renderEntries(directories.get("") ?? root)
              ) : (
                <p className="project-empty">{t("目录为空")}</p>
              )
            ) : (
              <Loading label={t("正在读取文件")} />
            )}
          </nav>
        </div>
        <div className="project-preview">
          <div className="project-filebar">
            <Button
              variant="ghost"
              size="icon-small"
              className="project-back"
              aria-label={t("返回目录")}
              onClick={() =>
                project?.update({ path: undefined, line: undefined })
              }
            >
              <ArrowLeftIcon />
            </Button>
            <span title={saved.path}>
              {saved.path ?? t("选择文件查看源码")}
            </span>
            {file && (
              <Button
                variant="ghost"
                size="icon-small"
                aria-label={t("复制文件内容")}
                onClick={() =>
                  void navigator.clipboard.writeText(file.text).catch(report)
                }
              >
                <CopyIcon />
              </Button>
            )}
          </div>
          {file ? (
            <ProjectCode
              key={file.path}
              file={file}
              scroll={saved.scroll ?? 0}
              line={saved.line}
              onScroll={(scroll) =>
                project?.update({ scroll, line: undefined })
              }
            />
          ) : loading ? (
            <Loading label={t("正在读取文件")} />
          ) : (
            <div className="project-empty">{t("选择文件查看源码")}</div>
          )}
        </div>
      </div>
    </section>
  );
}
