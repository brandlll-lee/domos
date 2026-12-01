import type { BotPresence } from "@domos/agent/bots";
import type { PrivateConversation } from "@domos/agent/conversations";
import { BotAvatar, EngineMark } from "@domos/ui/avatar";
import { Button } from "@domos/ui/controls";
import { TextField } from "@domos/ui/field";
import { LoadingDots } from "@domos/ui/loading";
import { dateTimeFormat } from "@domos/ui/locale";
import { ActionMenu } from "@domos/ui/menu";
import { StatusDot } from "@domos/ui/status-dot";
import { t, useLocale } from "@domos/ui/use-locale";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { HandPalmIcon } from "@phosphor-icons/react/dist/csr/HandPalm";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { type ComponentProps, useState } from "react";
import { client } from "../../client.ts";
import { useWorkAction } from "../bots/details/use-bot-work.ts";
import { flushModelSettings } from "../models/model-state.ts";
import { useErrorNotice } from "../notices.tsx";
import { useAttention } from "./attention.tsx";
import { ChatCommandDialog, CommandRow } from "./command-dialog.tsx";
import { conversationTime } from "./format.ts";
import { useCommandSelection } from "./use-command-selection.ts";

export const conversationRoute = (botId: number, id: number) =>
  id === botId ? `bot/${botId}` : `bot/${botId}/${id}`;
export function selectConversation(botId: number, id: number) {
  window.location.hash = `bot/${botId}/${id}`;
}
export async function createConversation(
  botId: number,
  source: number,
  requestId: string,
) {
  await flushModelSettings(source);
  const conversation = await client.conversations.create({
    botId,
    source,
    requestId,
  });
  selectConversation(botId, conversation.id);
}

const conversationStatus = {
  working: {
    get label() {
      return t("工作中");
    },
    Icon: undefined,
  },
  queued: {
    get label() {
      return t("排队中");
    },
    Icon: ClockIcon,
  },
  waiting: {
    get label() {
      return t("等待处理");
    },
    Icon: HandPalmIcon,
  },
  failed: {
    get label() {
      return t("失败");
    },
    Icon: XIcon,
  },
};

export function ConversationState({
  provider,
  status,
  updatedAt,
  unread,
  now,
}: {
  provider: PrivateConversation["provider"];
  status: PrivateConversation["status"];
  updatedAt?: number;
  unread: number;
  now: number;
}) {
  useLocale();
  const mark = status === "idle" ? undefined : conversationStatus[status];
  const label = [mark?.label, unread > 0 && t("未读")]
    .filter(Boolean)
    .join("，");
  return (
    <>
      {(label || provider) && (
        <span
          className="conversation-status"
          data-status={status}
          title={label || provider}
        >
          {status === "working" ? (
            <LoadingDots label={label} />
          ) : mark?.Icon ? (
            <mark.Icon role="img" aria-label={label} aria-hidden={false} />
          ) : unread > 0 ? (
            <StatusDot tone="positive" label={label} />
          ) : provider ? (
            <EngineMark provider={provider} />
          ) : null}
        </span>
      )}
      {updatedAt && (
        <time
          dateTime={new Date(updatedAt).toISOString()}
          title={dateTimeFormat({
            year: "numeric",
            month: "numeric",
            day: "numeric",
            hour: "numeric",
            minute: "numeric",
            second: "numeric",
            hour12: false,
          }).format(updatedAt)}
        >
          {conversationTime(updatedAt, now)}
        </time>
      )}
    </>
  );
}

export function ConversationActions({
  botId,
  item,
  onRename,
  ...props
}: Pick<ComponentProps<typeof ActionMenu>, "trigger" | "onOpenChange"> & {
  botId: number;
  item: PrivateConversation;
  onRename: () => void;
}) {
  useLocale();
  const action = useWorkAction();
  useErrorNotice(action.error);
  return (
    <ActionMenu
      {...props}
      label={t("会话操作")}
      disabled={action.busy}
      items={[
        { label: t("重命名"), onSelect: onRename },
        {
          label: item.archived ? t("恢复会话") : t("归档"),
          disabled: action.busy,
          onSelect: () =>
            void action.run(["archive", item.id], () =>
              client.conversations.update({
                botId,
                id: item.id,
                archived: !item.archived,
              }),
            ),
        },
      ]}
    />
  );
}

export function ConversationsDialog({
  bot,
  current,
  open,
  onOpenChange,
  initialConversation,
}: {
  bot: BotPresence;
  current: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialConversation?: PrivateConversation;
}) {
  useLocale();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("active");
  const [editing, setEditing] = useState(initialConversation);
  const [title, setTitle] = useState(initialConversation?.title ?? "");
  const action = useWorkAction();
  useErrorNotice(action.error);
  const attention = useAttention();
  const items = (bot.conversations ?? []).filter(
    (item) =>
      item.archived === (tab === "archived") &&
      item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const command = useCommandSelection(
    items.map((item) => String(item.id)),
    `${open}:${bot.id}:${query}:${tab}`,
    String(current),
  );
  const now = Date.now();
  return (
    <ChatCommandDialog
      title={
        editing ? (
          t("会话名称")
        ) : (
          <span className="conversation-dialog-identity">
            <BotAvatar botId={bot.id} seed={bot.avatar} />
            <span>
              {bot.name} {t(" 的会话")}
            </span>
          </span>
        )
      }
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={command.onOpenChangeComplete}
      initialFocus={editing ? undefined : () => command.input.current}
      headerActions={
        !editing && (
          <Button
            size="small"
            variant="ghost"
            pending={action.busy}
            onClick={() =>
              void action.run("create", async (requestId) => {
                await createConversation(bot.id, current, requestId);
                onOpenChange(false);
              })
            }
          >
            {t("新建会话")}
          </Button>
        )
      }
      search={
        editing
          ? undefined
          : {
              inputRef: command.input,
              "aria-label": t("搜索会话"),
              placeholder: t("搜索会话"),
              value: query,
              onValueChange: setQuery,
              ...command.inputProps,
            }
      }
      tabs={{
        value: tab,
        onValueChange: setTab,
        label: t("会话范围"),
        items: [
          { value: "active", label: t("活跃") },
          { value: "archived", label: t("已归档") },
        ],
      }}
      footer={
        editing ? (
          <>
            <Button variant="ghost" onClick={() => setEditing(undefined)}>
              {t("取消")}
            </Button>
            <Button
              disabled={!title.trim()}
              pending={action.busy}
              onClick={() =>
                void action.run("rename", async () => {
                  await client.conversations.update({
                    botId: bot.id,
                    id: editing.id,
                    title,
                  });
                  setEditing(undefined);
                })
              }
            >
              {t("保存")}
            </Button>
          </>
        ) : undefined
      }
    >
      {editing ? (
        <TextField
          label={t("名称")}
          value={title}
          onValueChange={setTitle}
          maxLength={80}
          autoFocus
        />
      ) : (
        <table
          className="command-results"
          {...command.listProps}
          aria-label={t("会话")}
        >
          <tbody>
            {items.map((item) => (
              <CommandRow
                key={item.id}
                id={String(item.id)}
                command={command}
                className="command-conversation"
                current={item.id === current}
                onOpen={() => {
                  selectConversation(bot.id, item.id);
                  onOpenChange(false);
                }}
                actions={
                  <ConversationActions
                    botId={bot.id}
                    item={item}
                    onOpenChange={(open) =>
                      command.menuOpenChange(String(item.id), open)
                    }
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon-small"
                        aria-label={t("{0}的操作", [item.title])}
                      >
                        <DotsThreeIcon />
                      </Button>
                    }
                    onRename={() => {
                      setTitle(item.title);
                      setEditing(item);
                    }}
                  />
                }
              >
                <span className="conversation-row-title">{item.title}</span>
                <ConversationState
                  provider={item.provider}
                  status={item.status}
                  updatedAt={item.updatedAt}
                  unread={
                    attention?.counts[conversationRoute(bot.id, item.id)] ?? 0
                  }
                  now={now}
                />
              </CommandRow>
            ))}
            {!items.length && (
              <tr>
                <td colSpan={2} className="sidebar-empty">
                  {t("没有匹配的会话")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </ChatCommandDialog>
  );
}
