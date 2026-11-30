import { Popover } from "@base-ui/react/popover";
import { numberFormat } from "@domos/ui/locale";
import { t, useLocale } from "@domos/ui/use-locale";
import type { ReactElement, ReactNode } from "react";
import { Progress } from "./progress.tsx";
import "./context-window.css";

const tokens = (value: number | null | undefined) =>
  value == null
    ? t("未提供")
    : numberFormat({
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(value);

export function contextPercent(
  used: number | null | undefined,
  capacity: number | null | undefined,
) {
  return used != null && capacity != null && capacity > 0
    ? Math.min(100, (used / capacity) * 100)
    : null;
}

const share = (value: number | null) =>
  value == null
    ? "—"
    : `${numberFormat({ maximumFractionDigits: 1 }).format(value)}%`;

export function ContextWindow({
  used,
  capacity,
  estimated,
  trigger,
  children,
}: {
  used: number | null | undefined;
  capacity: number | null | undefined;
  estimated?: boolean;
  trigger: ReactElement;
  children?: ReactNode;
}) {
  useLocale();
  const percent = contextPercent(used, capacity);
  const free =
    used != null && capacity != null ? Math.max(0, capacity - used) : null;
  return (
    <Popover.Root>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          className="context-window-positioner"
        >
          <Popover.Popup className="popover-surface context-window-popup">
            <header className="context-window-head">
              <Popover.Title>{t("上下文窗口")}</Popover.Title>
              <span
                className="context-window-total"
                title={`${tokens(used)} / ${tokens(capacity)}`}
              >
                {tokens(used)} / {tokens(capacity)}
              </span>
            </header>
            <Progress value={percent} label={t("已用 {0}", [share(percent)])} />
            <dl className="context-window-rows">
              <div>
                <dt>
                  <i aria-hidden="true" />
                  {t("已用")}
                  {estimated ? t("（估算）") : ""}
                </dt>
                <dd>{tokens(used)}</dd>
                <dd>{share(percent)}</dd>
              </div>
              <div>
                <dt>
                  <i aria-hidden="true" className="context-window-free" />
                  {t("剩余")}
                </dt>
                <dd>{tokens(free)}</dd>
                <dd>{share(percent == null ? null : 100 - percent)}</dd>
              </div>
            </dl>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
