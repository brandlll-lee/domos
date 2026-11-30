import { Button } from "@domos/ui/controls";
import { Dialog, PanelDialog } from "@domos/ui/dialog";
import { t, useLocale } from "@domos/ui/use-locale";
import { type ReactNode, useRef, useState } from "react";
import { SettingsContext } from "./context.ts";
import { SettingsPage } from "./page.tsx";
import {
  defaultSection,
  type SettingsAccess,
  type SettingsSection,
} from "./sections.tsx";
import "./style.css";

export function SettingsRoot({
  children,
  ...access
}: SettingsAccess & { children: ReactNode }) {
  useLocale();
  const [open, setOpen] = useState(false);
  const [showing, setShowing] = useState(false);
  const [section, setSection] = useState(defaultSection);
  const [botId, setBotId] = useState<number>();
  const [discard, setDiscard] = useState(false);
  const [message, setMessage] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  function returnTarget() {
    const panel = document.querySelector<HTMLElement>(
      '.workspace-panel[data-side="inspector"][data-modal]',
    );
    if (
      panel &&
      document
        .getElementById("details-trigger")
        ?.getAttribute("aria-expanded") === "true"
    )
      return panel;
    return (
      [
        opener.current,
        document.getElementById("settings-trigger"),
        document.getElementById("contacts-trigger"),
      ].find((element) => element?.isConnected && element.checkVisibility()) ??
      null
    );
  }
  function finish() {
    setDiscard(false);
    setOpen(false);
  }
  function close() {
    if (content.current?.querySelector('[aria-busy="true"]')) {
      setMessage(t("正在保存。请等待操作完成。"));
      return;
    }
    if (content.current?.querySelector('[data-dirty="true"]')) {
      setDiscard(true);
      return;
    }
    finish();
  }
  function show(next: SettingsSection = defaultSection, target?: number) {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setSection(next);
    setBotId(target);
    setMessage("");
    setShowing(true);
    setOpen(true);
  }
  return (
    <SettingsContext
      value={{
        admin: access.admin,
        standalone: access.standalone,
        open: show,
        showing,
      }}
    >
      {children}
      <PanelDialog.Root
        open={open}
        onOpenChangeComplete={(next) => {
          if (!next) setShowing(false);
        }}
        onOpenChange={(next) => {
          if (!next) close();
        }}
      >
        <PanelDialog.Portal>
          <PanelDialog.Backdrop className="dialog-backdrop" forceRender />
          <PanelDialog.Popup
            className="dialog-popup settings-window"
            initialFocus={() =>
              content.current?.querySelector<HTMLElement>(".settings-main") ??
              null
            }
            finalFocus={returnTarget}
          >
            <PanelDialog.Title className="sr-only">
              {t("设置")}
            </PanelDialog.Title>
            {showing && (
              <SettingsPage
                {...access}
                initialSection={section}
                onSectionChange={setSection}
                botId={botId}
                contentRef={content}
                message={message}
                onBack={close}
              />
            )}
          </PanelDialog.Popup>
        </PanelDialog.Portal>
      </PanelDialog.Root>
      <Dialog
        open={discard}
        onOpenChange={setDiscard}
        title={t("放弃未保存的配置？")}
        description={t("已保存的连接不受影响。")}
        finalFocus={() =>
          open ? document.getElementById("settings-back") : returnTarget()
        }
        footer={
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setDiscard(false)}>
              {t("继续编辑")}
            </Button>
            <Button onClick={finish}>{t("放弃更改")}</Button>
          </div>
        }
      >
        {null}
      </Dialog>
    </SettingsContext>
  );
}
