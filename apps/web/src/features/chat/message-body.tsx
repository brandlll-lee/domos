import { Button } from "@domos/ui/controls";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  type ReactNode,
  use,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { WorkspaceMode } from "../shell/workspace.tsx";

export function MessageBody({ children }: { children: ReactNode }) {
  useLocale();
  const mode = use(WorkspaceMode);
  const id = useId();
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    if (mode === "agent") {
      setLong(false);
      setExpanded(false);
      return;
    }
    if (!frame.current || !body.current) return;
    const threshold = Number.parseFloat(
      getComputedStyle(frame.current).maxHeight,
    );
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setLong(entry.contentRect.height > threshold);
    });
    observer.observe(body.current);
    return () => observer.disconnect();
  }, [mode]);
  return (
    <>
      <div
        id={id}
        ref={frame}
        className="message-body"
        data-folded={(long && !expanded) || undefined}
        data-expanded={expanded || undefined}
        onFocusCapture={() => {
          if (long) setExpanded(true);
        }}
      >
        <div ref={body}>{children}</div>
      </div>
      {long && (
        <Button
          className="message-expand"
          variant="ghost"
          size="small"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? t("收起") : t("展开")}
        </Button>
      )}
    </>
  );
}
