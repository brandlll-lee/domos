import { Button } from "@domos/ui/controls";
import { PanelDialog } from "@domos/ui/dialog";
import { ActionMenu } from "@domos/ui/menu";
import { layout } from "@domos/ui/tokens";
import { t, useLocale } from "@domos/ui/use-locale";
import { ChartBarIcon } from "@phosphor-icons/react/dist/csr/ChartBar";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { StorefrontIcon } from "@phosphor-icons/react/dist/csr/Storefront";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import {
  addTransitionType,
  createContext,
  type ReactNode,
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useState,
  ViewTransition,
} from "react";
import { flushSync } from "react-dom";
import { UpdatePrompt } from "../updates/view.tsx";
import { EnvironmentSwitcher } from "./environment-switcher.tsx";
import { useWorkspaceLayout } from "./layout.ts";
import { ResizeHandle } from "./resize-handle.tsx";
import { useSidebarMotion } from "./sidebar-motion.ts";
import { Titlebar } from "./titlebar.tsx";
import { saveWorkspaceView, workspaceView } from "./workspace-state.ts";
import "./style.css";
import "./agent-layout.css";

export const WorkspaceMode = createContext<"im" | "agent">("im");

export function Workspace({
  sidebar,
  inspector,
  detailsOpen,
  obscured,
  onDetailsChange,
  children,
  onSettings,
  onApps,
  onUsage,
  expanded = false,
  inspectorTitle = t("Bot详情"),
}: {
  sidebar: (compact: boolean, expand: () => void) => ReactNode;
  inspector: ReactNode;
  detailsOpen: boolean;
  obscured: boolean;
  onDetailsChange: (open: boolean) => void;
  children: ReactNode;
  onSettings: () => void;
  onApps: () => void;
  onUsage: () => void;
  expanded?: boolean;
  inspectorTitle?: string;
}) {
  useLocale();
  const sizing = useWorkspaceLayout(detailsOpen && !expanded);
  const sidebarMotion = useSidebarMotion(sizing.root);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [mode, setMode] = useState(() => workspaceView().mode ?? "im");
  const [menuError, setMenuError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [, interruptTransition] = useReducer(
    (version: number) => version + 1,
    0,
  );
  const beginDrag = useCallback(
    (moving: boolean) => {
      if (moving) sidebarMotion.finish();
      setDragging(moving);
    },
    [sidebarMotion.finish],
  );
  useLayoutEffect(() => {
    // The viewport can change before its resize event reaches React.
    if (sizing.available !== window.innerWidth)
      document.activeViewTransition?.skipTransition();
  });
  useEffect(() => {
    const interrupt = () => {
      const transition = document.activeViewTransition;
      if (!transition) return;
      transition.skipTransition();
      flushSync(interruptTransition);
    };
    // React pauses synthetic events while the transition snapshot commits.
    window.addEventListener("pointerdown", interrupt, true);
    window.addEventListener("keydown", interrupt, true);
    window.addEventListener("beforeinput", interrupt, true);
    return () => {
      window.removeEventListener("pointerdown", interrupt, true);
      window.removeEventListener("keydown", interrupt, true);
      window.removeEventListener("beforeinput", interrupt, true);
    };
  }, []);
  useEffect(() => {
    const close = () => setContactsOpen(false);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);
  const desktopMenu = async () => {
    setMenuError("");
    try {
      const result = await window.domosDesktop?.menu();
      if (!result?.ok) setMenuError(t("无法打开桌面菜单"));
    } catch {
      setMenuError(t("无法打开桌面菜单"));
    }
  };
  const panels = [
    {
      side: "sidebar" as const,
      title: t("联系人"),
      modal: sizing.mobile,
      open: !sizing.mobile || contactsOpen,
      change: setContactsOpen,
      content: sidebar(sizing.compact, () =>
        sidebarMotion.change(sizing.expandSidebar),
      ),
    },
    {
      side: "inspector" as const,
      title: inspectorTitle,
      modal: sizing.overlay || expanded,
      open: detailsOpen,
      change: onDetailsChange,
      content: inspector,
    },
  ];
  return (
    <WorkspaceMode value={mode}>
      <div
        className="workspace"
        data-mode={mode}
        ref={sizing.setRoot}
        data-mobile={sizing.mobile || undefined}
        data-sidebar-compact={sizing.compact || undefined}
        data-platform={window.domosDesktop?.platform}
        data-details={
          (detailsOpen && !sizing.overlay && !expanded) || undefined
        }
        style={{
          gridTemplateColumns: `${sizing.mobile ? 0 : sizing.widths.sidebar}px minmax(0, 1fr) ${detailsOpen && !sizing.overlay && !expanded ? sizing.widths.inspector : 0}px`,
        }}
      >
        <Titlebar />
        {sizing.mobile && (
          <Button
            id="contacts-trigger"
            className="contacts-trigger"
            variant="ghost"
            size="icon-small"
            aria-label={t("联系人")}
            onClick={() =>
              startTransition(() => {
                addTransitionType("panel-layout");
                setContactsOpen(true);
              })
            }
          >
            <ListIcon />
          </Button>
        )}
        <div
          className="workspace-content"
          data-resizing={dragging || undefined}
        >
          {children}
        </div>
        {panels.map(({ side, title, modal, open, change, content }) => (
          <PanelDialog.Root
            key={side}
            open={open && !obscured}
            modal={modal}
            disablePointerDismissal={!modal}
            onOpenChange={(open) =>
              startTransition(() => {
                addTransitionType("panel-layout");
                change(open);
              })
            }
          >
            <PanelDialog.Portal
              container={sizing.root}
              keepMounted
              style={{ display: "contents" }}
            >
              {modal && <PanelDialog.Backdrop className="panel-backdrop" />}
              <ViewTransition
                update={
                  side === "sidebar" && !dragging
                    ? { default: "none", "panel-layout": "panel-layout" }
                    : "none"
                }
              >
                <PanelDialog.Popup
                  className="workspace-panel"
                  data-side={side}
                  data-modal={modal || undefined}
                  data-expanded={
                    (side === "inspector" && expanded) || undefined
                  }
                  aria-modal={modal || undefined}
                  style={{
                    width:
                      modal && side === "inspector"
                        ? undefined
                        : sizing.widths[side],
                  }}
                  initialFocus={modal}
                  finalFocus={() => {
                    if (obscured) return false;
                    if (document.activeElement?.closest(".workspace-content"))
                      return false;
                    const trigger = document.getElementById(
                      side === "sidebar"
                        ? "contacts-trigger"
                        : "details-trigger",
                    );
                    return trigger?.closest("[inert], [aria-hidden='true']")
                      ? false
                      : trigger;
                  }}
                >
                  <PanelDialog.Title className="sr-only">
                    {title}
                  </PanelDialog.Title>
                  {!modal && (
                    <ResizeHandle
                      side={side}
                      width={sizing.widths[side]}
                      min={
                        side === "sidebar"
                          ? layout.sidebar.compact
                          : layout[side].min
                      }
                      max={sizing.maximum[side]}
                      onResize={(width) => sizing.resize(side, width)}
                      onCommit={(width) => {
                        const commit = () => sizing.resize(side, width, true);
                        if (
                          side === "sidebar" &&
                          !dragging &&
                          (width === layout.sidebar.compact) !== sizing.compact
                        )
                          sidebarMotion.change(commit);
                        else commit();
                      }}
                      onToggle={
                        side === "sidebar"
                          ? () => sidebarMotion.change(sizing.toggleSidebar)
                          : undefined
                      }
                      onDragChange={beginDrag}
                    />
                  )}
                  <div className="panel-body">
                    {side === "sidebar" && modal && (
                      <PanelDialog.Close
                        className="contacts-close"
                        aria-label={t("关闭联系人")}
                        render={<Button variant="ghost" size="icon-small" />}
                      >
                        <XIcon />
                      </PanelDialog.Close>
                    )}
                    {side === "sidebar" && (
                      <EnvironmentSwitcher compact={sizing.compact} />
                    )}
                    {content}
                    {side === "sidebar" && (
                      <UpdatePrompt
                        compact={sizing.compact}
                        onDetails={onSettings}
                      />
                    )}
                    {side === "sidebar" && (
                      <footer className="sidebar-footer">
                        <ActionMenu
                          label={t("用户菜单")}
                          side="top"
                          trigger={
                            <Button
                              id="settings-trigger"
                              variant="secondary"
                              size="icon"
                              aria-label={t("用户菜单")}
                              title={t("用户菜单")}
                              hint={sizing.compact ? t("用户菜单") : undefined}
                            >
                              <UserIcon aria-hidden="true" />
                            </Button>
                          }
                          items={[
                            {
                              label:
                                mode === "im"
                                  ? t("切换到 Agent 工作台")
                                  : t("切换到 IM 聊天"),
                              icon: <ListIcon />,
                              onSelect: () => {
                                const next = mode === "im" ? "agent" : "im";
                                saveWorkspaceView({ mode: next });
                                setMode(next);
                              },
                            },
                            {
                              label: t("设置"),
                              icon: <GearSixIcon />,
                              onSelect: () => {
                                setContactsOpen(false);
                                onSettings();
                              },
                            },
                            {
                              label: t("用量"),
                              icon: <ChartBarIcon />,
                              onSelect: () => {
                                setContactsOpen(false);
                                onUsage();
                              },
                            },
                            ...(window.domosDesktop
                              ? [
                                  {
                                    label: t("桌面操作"),
                                    icon: <DotsThreeIcon />,
                                    onSelect: () => void desktopMenu(),
                                  },
                                ]
                              : []),
                          ]}
                        />
                        <Button
                          variant="secondary"
                          size="small"
                          className="apps-trigger"
                          aria-label={t("应用连接")}
                          title={t("应用连接")}
                          hint={sizing.compact ? t("应用连接") : undefined}
                          onClick={onApps}
                        >
                          <StorefrontIcon aria-hidden="true" />
                          <span>{t("应用连接")}</span>
                        </Button>
                        {menuError && (
                          <p className="sidebar-menu-error" role="alert">
                            {menuError}
                          </p>
                        )}
                      </footer>
                    )}
                  </div>
                </PanelDialog.Popup>
              </ViewTransition>
            </PanelDialog.Portal>
          </PanelDialog.Root>
        ))}
      </div>
    </WorkspaceMode>
  );
}
