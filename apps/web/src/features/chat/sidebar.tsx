import type { Bot, BotPresence } from "@domos/agent/bots";
import type { PrivateConversation } from "@domos/agent/conversations";
import type { Team } from "@domos/agent/teams";
import { BotAvatar } from "@domos/ui/avatar";
import { Button } from "@domos/ui/controls";
import { PanelDialog } from "@domos/ui/dialog";
import { CollapsibleParts } from "@domos/ui/disclosure";
import { ActionMenu } from "@domos/ui/menu";
import { ScrollArea } from "@domos/ui/scroll-area";
import { t, useLocale } from "@domos/ui/use-locale";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { RobotIcon } from "@phosphor-icons/react/dist/csr/Robot";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/csr/UsersThree";
import { type RefObject, useEffect, useRef, useState } from "react";
import { prepareCharacters } from "../bots/character-state.ts";
import { CreateBot } from "../bots/create-bot.tsx";
import { useWorkAction } from "../bots/details/use-bot-work.ts";
import { useErrorNotice } from "../notices.tsx";
import { SidebarMenu, SidebarMenuItem } from "../shell/sidebar-menu.tsx";
import { saveWorkspaceView, workspaceView } from "../shell/workspace-state.ts";
import { useAttention } from "./attention.tsx";
import { TeamAvatar } from "./bot-reference.tsx";
import {
  ConversationActions,
  ConversationState,
  ConversationsDialog,
  conversationRoute,
  createConversation,
} from "./conversations.tsx";
import { chatCopy } from "./copy.ts";
import { TeamDialog } from "./team-dialog.tsx";
import { useChatPrefetch } from "./use-chat.ts";

export const selectTeam = (team: Team) => {
  window.location.hash = `team/${team.id}`;
};

export const contactPreview = (bot: BotPresence) =>
  bot.busy ? chatCopy.working : bot.preview || t("开始对话");

export function Sidebar({
  bots,
  teams,
  onTeamsChange,
  selected,
  conversationId,
  connected,
  onBotCreated,
  onSelect,
  compact,
  onSearch,
  searchTrigger,
}: {
  bots: BotPresence[];
  teams: Team[];
  onTeamsChange: (teams: Team[]) => void;
  selected: Bot;
  conversationId: number;
  connected: boolean;
  onBotCreated: (bot: Bot) => void;
  onSelect: () => void;
  compact: boolean;
  onSearch: () => void;
  searchTrigger: RefObject<HTMLButtonElement | null>;
}) {
  useLocale();
  const [expanded, setExpanded] = useState(() => workspaceView().expandedBots);
  const [showAll, setShowAll] = useState<Record<number, boolean>>({});
  const [browsing, setBrowsing] = useState<{
    botId: number;
    conversation?: PrivateConversation;
  }>();
  const browsingBot = bots.find((bot) => bot.id === browsing?.botId);
  const prefetch = useChatPrefetch();
  const [heldOrder, setHeldOrder] = useState<number[]>();
  const holdOrder = (node: HTMLElement) =>
    setHeldOrder(
      (held) =>
        held ??
        Array.from(
          node.querySelectorAll<HTMLElement>("[data-conversation-id]"),
          (row) => Number(row.dataset.conversationId),
        ),
    );
  useEffect(() => {
    const release = () => setHeldOrder(undefined);
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, []);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const [creation, setCreation] = useState<"bot" | "team">();
  const action = useWorkAction();
  useErrorNotice(action.error);
  const attention = useAttention();
  const currentChat = window.location.hash.startsWith("#team/")
    ? window.location.hash.slice(1)
    : conversationRoute(selected.id, conversationId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <aside className="sidebar" data-compact={compact || undefined}>
      <div className="sidebar-toolbar">
        <span className="sidebar-heading">Bots</span>
        <ActionMenu
          label={t("新建")}
          trigger={
            <Button
              ref={createTrigger}
              variant="ghost"
              size="icon-small"
              aria-label={t("新建")}
              title={t("新建")}
              hint={compact ? t("新建") : undefined}
              pending={action.busy}
            >
              <PlusIcon />
            </Button>
          }
          items={[
            {
              label: t("新建 Bot"),
              icon: <RobotIcon />,
              onSelect: () => {
                void action.run("create-prepare", async () => {
                  await prepareCharacters();
                  setCreation("bot");
                });
              },
            },
            {
              label: t("新建团队"),
              icon: <UsersThreeIcon />,
              onSelect: () => setCreation("team"),
            },
          ]}
        />
        <Button
          ref={searchTrigger}
          variant="ghost"
          size="icon-small"
          aria-label={chatCopy.search}
          title={chatCopy.search}
          hint={compact ? chatCopy.search : undefined}
          aria-haspopup="dialog"
          onClick={onSearch}
        >
          <MagnifyingGlass />
        </Button>
        <ActionMenu
          label={t("提醒设置")}
          trigger={
            <Button
              variant="ghost"
              size="icon-small"
              aria-label={t("提醒设置")}
              title={t("提醒设置")}
              hint={compact ? t("提醒设置") : undefined}
            >
              <BellIcon />
            </Button>
          }
          items={[
            {
              label: attention?.preferences.muted[currentChat]
                ? t("开启当前聊天提醒")
                : t("静音当前聊天"),
              onSelect: () => attention?.mute(currentChat),
            },
            {
              label: attention?.preferences.silent
                ? t("开启所有提醒")
                : t("暂停所有提醒"),
              onSelect: () => attention?.mute(),
            },
          ]}
        />
      </div>
      <ScrollArea className="sidebar-scroll">
        <nav aria-label={chatCopy.conversations}>
          {bots.length ? (
            bots.map((bot) => {
              const sessions = bot.conversations ?? [];
              const active =
                !currentChat.startsWith("team/") && bot.id === selected.id;
              const current = active
                ? conversationId
                : (workspaceView().conversations[String(bot.id)] ?? bot.id);
              const target =
                sessions.find(
                  (item) => item.id === current && !item.archived,
                ) ?? sessions.find((item) => item.id === bot.id);
              const preview =
                target?.id === bot.id && bot.lastMessageAt && bot.preview
                  ? bot.preview
                  : target?.title;
              const visible = sessions
                .filter(
                  (item) =>
                    !item.archived ||
                    (active && item.id === current) ||
                    item.status === "working" ||
                    item.status === "waiting" ||
                    item.status === "queued",
                )
                .map((item) => ({
                  item,
                  unread:
                    attention?.counts[conversationRoute(bot.id, item.id)] ?? 0,
                  status: connected ? item.status : ("idle" as const),
                }));
              const priority = visible.filter(
                (row) => row.status !== "idle" || row.unread > 0,
              );
              const idle = visible.filter(
                (row) => row.status === "idle" && row.unread === 0,
              );
              const recent = idle.slice(0, 3);
              const activeIdle =
                active && idle.find((row) => row.item.id === current);
              if (activeIdle && !recent.includes(activeIdle))
                recent[2] = activeIdle;
              const extra = idle.length - recent.length;
              const all = showAll[bot.id];
              const open = expanded[bot.id] ?? active;
              const rows = [...priority, ...(all ? idle : recent)];
              if (heldOrder) {
                const ranks = new Map(
                  heldOrder.map((id, index) => [id, index]),
                );
                rows.push(
                  ...visible.filter(
                    (row) => ranks.has(row.item.id) && !rows.includes(row),
                  ),
                );
                rows.sort(
                  (a, b) =>
                    (ranks.get(a.item.id) ?? Infinity) -
                    (ranks.get(b.item.id) ?? Infinity),
                );
              }
              const foldedAttention =
                !open &&
                (priority.find((row) => row.status === "waiting") ??
                  priority.find((row) => row.status === "failed"));
              const parentCurrent =
                active &&
                (compact ||
                  !open ||
                  !visible.some((row) => row.item.id === current))
                  ? "page"
                  : undefined;
              const listId = `bot-${bot.id}-conversations`;
              const toggle = (nextOpen: boolean) => {
                if (nextOpen === open) return;
                const next = { ...expanded, [bot.id]: nextOpen };
                setExpanded(next);
                saveWorkspaceView({ expandedBots: next });
              };
              const unread = sessions.reduce(
                (total, item) =>
                  total +
                  (attention?.counts[conversationRoute(bot.id, item.id)] ?? 0),
                0,
              );
              const create = () =>
                void action.run(["conversation", bot.id], (requestId) =>
                  createConversation(bot.id, current, requestId),
                );
              return (
                <CollapsibleParts.Root
                  key={bot.id}
                  className="bot-conversations"
                  open={open && !compact}
                  onOpenChange={toggle}
                >
                  <div
                    className="bot-contact-heading"
                    data-current={parentCurrent ? true : undefined}
                    data-attention={foldedAttention ? true : undefined}
                  >
                    <SidebarMenu
                      label={bot.name}
                      hover
                      trigger={
                        <button
                          type="button"
                          className="bot-menu-trigger"
                          title={bot.name}
                          aria-label={bot.name}
                          aria-current={compact ? parentCurrent : undefined}
                        >
                          <BotAvatar
                            botId={bot.id}
                            interactive
                            seed={bot.avatar}
                            state={connected && bot.busy ? "running" : "idle"}
                            statusLabel={chatCopy.botWorking}
                            unread={unread}
                          />
                        </button>
                      }
                      header={
                        <SidebarMenuItem
                          label={t("新建会话")}
                          onClick={create}
                          disabled={action.busy}
                        >
                          <PlusIcon />
                        </SidebarMenuItem>
                      }
                      footer={
                        <SidebarMenuItem
                          label={t("管理会话")}
                          onClick={() => setBrowsing({ botId: bot.id })}
                        >
                          <GearSixIcon />
                        </SidebarMenuItem>
                      }
                    >
                      {[...priority, ...idle].map(
                        ({ item, status, unread }) => (
                          <SidebarMenuItem
                            key={item.id}
                            label={item.title}
                            current={active && item.id === current}
                            onClick={() => {
                              window.location.hash = `bot/${bot.id}/${item.id}`;
                              onSelect();
                            }}
                            {...prefetch(item.id)}
                          >
                            <ConversationState
                              provider={item.provider}
                              status={status}
                              updatedAt={item.updatedAt}
                              unread={unread}
                              now={now}
                            />
                          </SidebarMenuItem>
                        ),
                      )}
                    </SidebarMenu>
                    <PanelDialog.Close
                      className="contact-row"
                      render={<a href={`#bot/${bot.id}`} />}
                      onClick={onSelect}
                      {...prefetch(target?.id ?? bot.id)}
                      aria-label={bot.name}
                      tabIndex={compact ? -1 : undefined}
                      aria-hidden={compact || undefined}
                      aria-current={compact ? undefined : parentCurrent}
                    >
                      <div className="chat-preview">
                        <strong>{bot.name}</strong>
                        {!open && preview && <span>{preview}</span>}
                      </div>
                    </PanelDialog.Close>
                    <div className="bot-contact-actions">
                      {foldedAttention && (
                        <ConversationState
                          provider={undefined}
                          status={foldedAttention.status}
                          unread={0}
                          now={now}
                        />
                      )}
                      <Button
                        className="conversation-create"
                        variant="ghost"
                        size="icon-small"
                        aria-label={t("为 {0} 新建会话", [bot.name])}
                        title={t("新建会话")}
                        pending={action.busy}
                        onClick={create}
                        tabIndex={compact ? -1 : undefined}
                        aria-hidden={compact || undefined}
                      >
                        <PlusIcon />
                      </Button>
                      {sessions.length > 0 && (
                        <CollapsibleParts.Trigger
                          render={<Button variant="ghost" size="icon-small" />}
                          className="conversation-toggle"
                          aria-label={t("{0}的会话", [bot.name])}
                          aria-expanded={open}
                          aria-controls={open && !compact ? listId : undefined}
                          tabIndex={compact ? -1 : undefined}
                          aria-hidden={compact || undefined}
                          onKeyDown={(event) => {
                            if (
                              event.key !== "ArrowRight" &&
                              event.key !== "ArrowLeft"
                            )
                              return;
                            event.preventDefault();
                            toggle(event.key === "ArrowRight");
                          }}
                        >
                          <CaretDownIcon />
                        </CollapsibleParts.Trigger>
                      )}
                    </div>
                  </div>
                  {visible.length > 0 && (
                    <CollapsibleParts.Panel className="disclosure-panel conversation-panel">
                      <nav
                        id={listId}
                        className="conversation-children"
                        aria-label={t("{0}的会话列表", [bot.name])}
                        inert={compact}
                        onPointerEnter={(event) => {
                          if (event.pointerType !== "touch")
                            holdOrder(event.currentTarget);
                        }}
                        onPointerLeave={() => setHeldOrder(undefined)}
                        onFocusCapture={(event) => {
                          if (event.currentTarget.contains(event.target))
                            holdOrder(event.currentTarget);
                        }}
                        onBlurCapture={(event) => {
                          if (
                            event.currentTarget.contains(event.target) &&
                            !event.currentTarget.contains(event.relatedTarget)
                          )
                            setHeldOrder(undefined);
                        }}
                      >
                        {rows.map(({ item, status, unread }) => (
                          <div
                            className="conversation-item"
                            key={item.id}
                            data-conversation-id={item.id}
                          >
                            <PanelDialog.Close
                              className="conversation-row"
                              render={<a href={`#bot/${bot.id}/${item.id}`} />}
                              onClick={onSelect}
                              {...prefetch(item.id)}
                              title={item.title}
                              aria-current={
                                !compact && active && item.id === current
                                  ? "page"
                                  : undefined
                              }
                            >
                              <span className="conversation-row-title">
                                {item.title}
                              </span>
                              <ConversationState
                                provider={item.provider}
                                status={status}
                                updatedAt={item.updatedAt}
                                unread={unread}
                                now={now}
                              />
                            </PanelDialog.Close>
                            <ConversationActions
                              botId={bot.id}
                              item={item}
                              onRename={() =>
                                setBrowsing({
                                  botId: bot.id,
                                  conversation: item,
                                })
                              }
                              trigger={
                                <Button
                                  className="conversation-actions"
                                  variant="ghost"
                                  size="icon-small"
                                  aria-label={t("{0}的操作", [item.title])}
                                >
                                  <DotsThreeIcon />
                                </Button>
                              }
                            />
                          </div>
                        ))}
                        {extra > 0 && (
                          <Button
                            variant="ghost"
                            size="small"
                            className="conversation-more"
                            aria-expanded={Boolean(all)}
                            onClick={() => {
                              setHeldOrder(undefined);
                              setShowAll({ ...showAll, [bot.id]: !all });
                            }}
                          >
                            {all
                              ? t("收起其余会话")
                              : t("展开其余 {0} 条", [extra])}
                          </Button>
                        )}
                      </nav>
                    </CollapsibleParts.Panel>
                  )}
                </CollapsibleParts.Root>
              );
            })
          ) : (
            <p className="sidebar-empty" role="status">
              {chatCopy.searchEmpty}
            </p>
          )}
          {teams.map((team) => (
            <PanelDialog.Close
              className="contact-row"
              key={team.id}
              render={<a href={`#team/${team.id}`} />}
              onClick={onSelect}
              aria-current={
                window.location.hash === `#team/${team.id}` ? "page" : undefined
              }
            >
              <TeamAvatar
                members={bots.filter((bot) => team.members.includes(bot.id))}
                unread={attention?.counts[`team/${team.id}`]}
              />
              <div className="chat-preview">
                <strong>{team.name}</strong>
                <span>
                  {team.purpose || t("{0} 位 Bot", [team.members.length])}
                </span>
              </div>
            </PanelDialog.Close>
          ))}
        </nav>
      </ScrollArea>
      {browsingBot && (
        <ConversationsDialog
          key={`${browsingBot.id}:${browsing?.conversation?.id ?? "list"}`}
          bot={browsingBot}
          initialConversation={browsing?.conversation}
          current={
            browsingBot.id === selected.id
              ? conversationId
              : (workspaceView().conversations[String(browsingBot.id)] ??
                browsingBot.id)
          }
          open
          onOpenChange={(open) => {
            if (!open) setBrowsing(undefined);
          }}
        />
      )}
      <CreateBot
        finalFocus={() => createTrigger.current}
        open={creation === "bot"}
        onOpenChange={(open) => setCreation(open ? "bot" : undefined)}
        onCreated={onBotCreated}
      />
      <TeamDialog
        finalFocus={() => createTrigger.current}
        open={creation === "team"}
        onOpenChange={(open) => setCreation(open ? "team" : undefined)}
        bots={bots}
        onSaved={(team) => {
          onTeamsChange([...teams, team]);
          selectTeam(team);
        }}
      />
    </aside>
  );
}
