import type { Bot } from "@domos/agent/bots";
import type { PrivateConversation } from "@domos/agent/conversations";
import { type InputMaterials, MAX_MATERIALS } from "@domos/agent/materials";
import { Button } from "@domos/ui/controls";
import { Popover } from "@domos/ui/popover";
import { t, useLocale } from "@domos/ui/use-locale";
import { ChatCircleIcon } from "@phosphor-icons/react/dist/csr/ChatCircle";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { HammerIcon } from "@phosphor-icons/react/dist/csr/Hammer";
import { PaperclipIcon } from "@phosphor-icons/react/dist/csr/Paperclip";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { useEffect, useRef, useState } from "react";
import {
  ConversationPicker,
  McpPicker,
  SkillPicker,
} from "./material-picker.tsx";
import "./composer-menu.css";
import { BotPicker } from "./bot-reference.tsx";

const titles = {
  get menu() {
    return t("添加内容");
  },
  get skills() {
    return t("技能");
  },
  mcp: "MCP",
  get conversations() {
    return t("引用会话");
  },
  get bots() {
    return t("选择 Bot");
  },
};

export function ComposerMenu({
  botId,
  disabled,
  filesDisabled,
  conversations,
  onFiles,
  materials,
  onMaterials,
  insertionPosition,
  onInsert,
  members,
  onBot,
}: {
  botId: number;
  disabled: boolean;
  filesDisabled: boolean;
  conversations: PrivateConversation[];
  onFiles: () => void;
  materials: InputMaterials;
  onMaterials: (materials: InputMaterials) => void;
  insertionPosition: () => number;
  onInsert: () => void;
  members: Bot[];
  onBot: (bot: Bot) => void;
}) {
  useLocale();
  const popup = useRef<HTMLDivElement>(null);
  const returnTarget = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<keyof typeof titles>("menu");
  useEffect(() => {
    if (open) {
      const target = returnTarget.current
        ? `[data-panel-target="${returnTarget.current}"]`
        : panel === "conversations"
          ? "input"
          : "button:not(:disabled)";
      (
        popup.current?.querySelector<HTMLElement>(target) ?? popup.current
      )?.focus();
      returnTarget.current = null;
    }
  }, [open, panel]);
  function insertAt(position: number) {
    const shift = <T extends { position?: number }>(item: T): T => ({
      ...item,
      ...(item.position !== undefined && item.position >= position
        ? { position: item.position + 1 }
        : {}),
    });
    return {
      bots: materials.bots?.map(shift),
      skills: materials.skills.map(shift),
      mcp: materials.mcp?.map(shift),
      context: materials.context.map(shift),
    };
  }
  function skill(value: InputMaterials["skills"][number]) {
    const existing = materials.skills.find((item) => item.id === value.id);
    const position = existing?.position ?? insertionPosition();
    const next = existing ? materials : insertAt(position);
    onMaterials({
      ...next,
      skills: [
        ...next.skills.filter((item) => item.id !== value.id),
        { ...value, position },
      ],
    });
    setOpen(false);
    onInsert();
  }
  function mcp(value: NonNullable<InputMaterials["mcp"]>[number]) {
    const existing = materials.mcp?.find((item) => item.id === value.id);
    const position = existing?.position ?? insertionPosition();
    const next = existing ? materials : insertAt(position);
    onMaterials({
      ...next,
      mcp: [
        ...(next.mcp ?? []).filter((item) => item.id !== value.id),
        { ...value, position },
      ],
    });
    setOpen(false);
    onInsert();
  }
  function context(value: InputMaterials["context"][number]) {
    const position = insertionPosition();
    const next = insertAt(position);
    onMaterials({
      ...next,
      context: [...next.context, { ...value, position }],
    });
    setOpen(false);
    onInsert();
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) setPanel("menu");
      }}
    >
      <Popover.Trigger
        render={
          <Button
            type="button"
            variant="secondary"
            size="icon"
            title={t("添加内容")}
            aria-label={t("添加内容")}
            disabled={disabled}
          />
        }
      >
        <PlusIcon />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="composer-menu-positioner"
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
        >
          <Popover.Popup
            ref={popup}
            className="popover-surface composer-menu-popup"
            data-panel={panel}
            aria-label={titles[panel]}
            onKeyDownCapture={(event) => {
              if (event.key === "Escape" && panel !== "menu") {
                event.preventDefault();
                event.stopPropagation();
                returnTarget.current = panel;
                setPanel("menu");
              }
            }}
            onKeyDown={(event) => {
              if (!(event.target instanceof HTMLButtonElement)) return;
              const elements = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                ),
              ];
              const index = elements.indexOf(event.target);
              const target =
                event.key === "ArrowDown"
                  ? elements[(index + 1) % elements.length]
                  : event.key === "ArrowUp"
                    ? elements[(index - 1 + elements.length) % elements.length]
                    : event.key === "Home"
                      ? elements[0]
                      : event.key === "End"
                        ? elements.at(-1)
                        : null;
              if (target) {
                event.preventDefault();
                target.focus();
              }
            }}
          >
            {panel !== "menu" && (
              <header className="composer-picker-head">
                <Popover.Title>{titles[panel]}</Popover.Title>
              </header>
            )}
            {panel === "menu" ? (
              <div role="menu" aria-label={titles.menu}>
                <button
                  type="button"
                  role="menuitem"
                  className="composer-menu-item"
                  disabled={filesDisabled}
                  onClick={() => {
                    setOpen(false);
                    onFiles();
                  }}
                >
                  <PaperclipIcon weight="light" />
                  {t("添加附件…")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="composer-menu-item"
                  disabled={
                    !conversations.length ||
                    materials.context.length >= MAX_MATERIALS
                  }
                  data-panel-target="conversations"
                  onClick={() => setPanel("conversations")}
                >
                  <ChatCircleIcon weight="light" />
                  {t("引用会话…")}
                </button>
                <hr className="composer-menu-separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="composer-menu-item"
                  data-panel-target="bots"
                  onClick={() => setPanel("bots")}
                >
                  <UsersIcon weight="light" />
                  {t("选择 Bot…")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="composer-menu-item"
                  disabled={materials.skills.length >= MAX_MATERIALS}
                  data-panel-target="skills"
                  onClick={() => setPanel("skills")}
                >
                  <FolderSimpleIcon weight="light" />
                  {t("使用技能…")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="composer-menu-item"
                  disabled={(materials.mcp?.length ?? 0) >= MAX_MATERIALS}
                  data-panel-target="mcp"
                  onClick={() => setPanel("mcp")}
                >
                  <HammerIcon weight="light" />
                  {t("引用 MCP…")}
                </button>
              </div>
            ) : panel === "bots" ? (
              <BotPicker
                bots={members}
                onSelect={(bot) => {
                  setOpen(false);
                  onBot(bot);
                }}
              />
            ) : panel === "skills" ? (
              <SkillPicker botId={botId} onSelect={skill} />
            ) : panel === "mcp" ? (
              <McpPicker botId={botId} onSelect={mcp} />
            ) : (
              <ConversationPicker
                botId={botId}
                conversations={conversations}
                onSelect={context}
              />
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
