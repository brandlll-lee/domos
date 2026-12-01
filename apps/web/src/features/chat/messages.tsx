import type { Bot, BotPresence } from "@domos/agent/bots";
import { type ChatMessage, messageText } from "@domos/agent/messages";
import type { TranscriptItem } from "@domos/agent/transcript";
import type { ChatView } from "@domos/agent/view";
import { WORK_TEXT_LENGTH } from "@domos/agent/work/limits";
import { Button } from "@domos/ui/controls";
import { Loading } from "@domos/ui/loading";
import { dateTimeFormat } from "@domos/ui/locale";
import { ActionMenu } from "@domos/ui/menu";
import { InlineNotice, MessageBubble } from "@domos/ui/message";
import { ScrollArea } from "@domos/ui/scroll-area";
import { t, useLocale } from "@domos/ui/use-locale";
import { ArrowBendUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowBendUpLeft";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import {
  memo,
  use,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { fileUrl } from "../files/actions.ts";
import { notifyError } from "../notices.tsx";
import { WorkspaceMode } from "../shell/workspace.tsx";
import type { WorkActivity } from "./activity-state.ts";
import { type AgentWorkGroup, agentTimeline } from "./agent-timeline.ts";
import { AgentTurnWork } from "./agent-turn.tsx";
import { Approval } from "./approvals.tsx";
import { Attachments } from "./attachments.tsx";
import { openChatTarget, useAttention } from "./attention.tsx";
import { BotReference } from "./bot-reference.tsx";
import { chatCopy } from "./copy.ts";
import { ErrorMessage } from "./error-message.tsx";
import { timeBreak } from "./format.ts";
import { LinkCard } from "./link-card.tsx";
import { MaterialChips } from "./material-chips.tsx";
import { materialTokens } from "./material-tokens.tsx";
import { MessageBody } from "./message-body.tsx";
import { MessageContent } from "./message-content.tsx";
import { MessageDetail } from "./message-detail.tsx";
import type { MessageTarget } from "./message-target.ts";
import { TakeoverCard } from "./takeover-card.tsx";
import { transcriptState } from "./transcript-state.ts";
import { useTranscript } from "./use-transcript.ts";
import { WorkingPresence } from "./working-presence.tsx";

function MessageFooter({
  message,
  actions,
  onReference,
}: {
  message: ChatMessage;
  actions: { label: string; onSelect: () => void }[];
  onReference?: (message: ChatMessage) => void;
}) {
  useLocale();
  const [copied, setCopied] = useState(false);
  if (message.pending || !messageText(message).trim()) return null;
  return (
    <div className="message-footer">
      <Button
        variant="ghost"
        size="icon-small"
        aria-label={copied ? t("已复制") : t("复制消息")}
        title={copied ? t("已复制") : t("复制消息")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(messageText(message));
            setCopied(true);
          } catch {
            notifyError(t("复制失败，请允许剪贴板访问"));
          }
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
      {onReference && messageText(message).length <= WORK_TEXT_LENGTH && (
        <Button
          variant="ghost"
          size="icon-small"
          aria-label={t("引用消息")}
          title={t("引用消息")}
          onClick={() => onReference(message)}
        >
          <ArrowBendUpLeftIcon />
        </Button>
      )}
      {actions.length > 0 && (
        <ActionMenu label={chatCopy.messageActions} items={actions} />
      )}
      {message.timestamp !== undefined && (
        <time
          dateTime={new Date(message.timestamp).toISOString()}
          title={dateTimeFormat({
            year: "numeric",
            month: "numeric",
            day: "numeric",
            hour: "numeric",
            minute: "numeric",
            second: "numeric",
          }).format(message.timestamp)}
        >
          {dateTimeFormat({
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(message.timestamp)}
        </time>
      )}
    </div>
  );
}

const MessageRow = memo(function MessageRow({
  item,
  botId,
  botName,
  bots,
  onResend,
  onReference,
  final,
}: {
  item: TranscriptItem;
  botId: number;
  botName: string;
  bots?: BotPresence[];
  onResend: (message: ChatMessage) => void;
  onReference?: (message: ChatMessage) => void;
  final?: boolean;
}) {
  useLocale();
  const agent = use(WorkspaceMode) === "agent";
  const streaming =
    agent && item.kind === "message" && Boolean(item.message.pending);
  const [liveLayout, setLiveLayout] = useState(streaming);
  if (streaming && !liveLayout) setLiveLayout(true);
  const key = `${item.kind}:${item.id}`;
  if (item.kind === "notice")
    return (
      <div
        className="task-notice"
        data-state={item.status}
        data-transcript-key={key}
        data-message-id={`failure:${item.id}`}
        data-session-id={item.sessionId ?? botId}
        data-incoming="true"
      >
        <ErrorMessage
          onInspect={() =>
            window.dispatchEvent(
              new CustomEvent("domos:work-open", {
                detail: { botId: item.sessionId ?? botId, turnId: item.id },
              }),
            )
          }
        >
          {item.error ?? chatCopy.taskFailed}
        </ErrorMessage>
      </div>
    );
  if (item.kind === "attachments")
    return (
      <div
        className="delivered-files"
        data-transcript-key={key}
        data-message-id={item.id}
        data-session-id={item.sessionId ?? botId}
        data-incoming="true"
      >
        <div className="attachment-message">
          <Attachments
            botId={item.sessionId ?? botId}
            files={item.files}
            inline
            author={item.author ?? bots?.find((bot) => bot.id === botId)}
          />
        </div>
      </div>
    );
  const { message } = item;
  botId = message.sessionId ?? botId;
  botName = message.author?.name ?? botName;
  const actions = message.pending
    ? []
    : [
        ...(message.role === "user"
          ? [{ label: chatCopy.resend, onSelect: () => onResend(message) }]
          : []),
        ...(!agent &&
        (message.role === "user" || message.role === "assistant") &&
        onReference &&
        messageText(message).trim() &&
        messageText(message).length <= WORK_TEXT_LENGTH
          ? [{ label: t("引用消息"), onSelect: () => onReference(message) }]
          : []),
      ];
  return (
    <article
      className={`message ${message.role}`}
      data-transcript-key={key}
      data-message-id={message.id}
      data-session-id={botId}
      data-streaming={streaming || undefined}
      data-live-layout={liveLayout || undefined}
      data-incoming={
        (message.role === "assistant" && message.cursor) ||
        message.approval ||
        message.takeover
          ? "true"
          : undefined
      }
      aria-label={
        message.role === "user"
          ? chatCopy.userMessage
          : message.approval
            ? t("{0} 的{1}", [
                botName,
                message.approval.request.kind === "question"
                  ? t("提问")
                  : t("审批"),
              ])
            : message.takeover
              ? t("{0} 的接管请求", [botName])
              : chatCopy.assistantMessage(botName)
      }
    >
      {message.author && (
        <div className="message-author">
          <BotReference bot={message.author} />
        </div>
      )}
      {message.routine && message.role === "assistant" && (
        <InlineNotice
          className="routine-source"
          align="center"
          icon="◷"
          onClick={
            message.routine.turnId
              ? () =>
                  window.dispatchEvent(
                    new CustomEvent("domos:work-open", {
                      detail: { botId, turnId: message.routine?.turnId },
                    }),
                  )
              : undefined
          }
        >
          {message.routine.title} {t(" · 计划")}{" "}
          {dateTimeFormat({
            hour: "2-digit",
            minute: "2-digit",
          }).format(message.routine.scheduledAt)}
        </InlineNotice>
      )}

      <div className="message-content-row">
        {message.link ? (
          <LinkCard botId={botId} link={message.link} />
        ) : message.notice ? (
          <InlineNotice align="center">{message.notice.text}</InlineNotice>
        ) : message.approval ? (
          (message.approval.state === "pending" &&
            message.approval.request.kind === "permission") ||
          message.approval.request.draft ||
          message.approval.request.credential ? (
            <MessageBubble side="incoming">
              <Approval botId={botId} message={message} />
            </MessageBubble>
          ) : (
            <Approval botId={botId} message={message} />
          )
        ) : message.takeover ? (
          <TakeoverCard botId={botId} message={message} />
        ) : (
          <MessageDetail botId={botId} message={message}>
            {(resolved) => {
              const files = !!resolved.attachments?.length;
              const images = resolved.content.filter(
                (part) => part.type === "image",
              );
              const attachments = files && (
                <Attachments
                  botId={botId}
                  files={resolved.attachments ?? []}
                  caption={messageText(resolved)}
                  inline={resolved.role === "assistant"}
                  author={
                    resolved.role === "user"
                      ? "user"
                      : (resolved.author ??
                        bots?.find((bot) => bot.id === botId))
                  }
                />
              );
              return (
                <div className="message-parts">
                  {(files || images.length > 0) && (
                    <div className="attachment-message">
                      {attachments}
                      <MessageContent content={images} />
                    </div>
                  )}
                  {(messageText(resolved).trim() ||
                    materialTokens(resolved.materials).length > 0 ||
                    resolved.reply) && (
                    <MessageBubble
                      side={resolved.role === "user" ? "outgoing" : "incoming"}
                    >
                      <MessageBody>
                        {resolved.reply && (
                          <button
                            type="button"
                            className="message-reply"
                            aria-label={t("回复「{0}」", [
                              resolved.reply.title,
                            ])}
                            onClick={() =>
                              openChatTarget({
                                chat:
                                  window.location.hash.slice(1) ||
                                  `bot/${botId}`,
                                botId,
                                sessionId: botId,
                                messageId: resolved.reply?.id ?? "",
                                cursor: resolved.reply?.cursor,
                              })
                            }
                          >
                            <span>↪ {resolved.reply.title}</span>
                            {resolved.reply.attachments?.[0] && (
                              <img
                                className="message-reply-image"
                                src={fileUrl(
                                  botId,
                                  resolved.reply.attachments[0].id,
                                )}
                                alt=""
                                loading="lazy"
                                decoding="async"
                              />
                            )}
                          </button>
                        )}
                        <MaterialChips materials={resolved.materials} />
                        <MessageContent
                          content={resolved.content.filter(
                            (part) => part.type !== "image",
                          )}
                          materials={resolved.materials}
                          user={resolved.role === "user"}
                          streaming={
                            agent &&
                            resolved.role === "assistant" &&
                            Boolean(resolved.pending)
                          }
                        />
                      </MessageBody>
                    </MessageBubble>
                  )}
                  {agent && (message.role === "user" || final) && (
                    <MessageFooter
                      message={resolved}
                      actions={actions}
                      onReference={onReference}
                    />
                  )}
                </div>
              );
            }}
          </MessageDetail>
        )}
        {!agent && actions.length > 0 && (
          <ActionMenu label={chatCopy.messageActions} items={actions} />
        )}
      </div>
    </article>
  );
});

export const Messages = memo(function Messages({
  botId,
  chatKey,
  chatRoute,
  ready,
  busy,
  bot,
  activity,
  bots,
  botName,
  createdAt,
  items: receivedItems,
  workView,
  connected,
  onResend,
  onReference,
  sentRequest,
  hasMore,
  loadingEarlier,
  earlierError,
  onEarlier,
  target,
  readingHistory,
  onLatest,
  hasNewer,
  loadingNewer,
  newerError,
  onNewer,
  obscured = false,
}: {
  botId: number;
  chatKey?: string;
  chatRoute?: string;
  ready: boolean;
  busy: boolean;
  bot: Bot;
  activity: WorkActivity[];
  bots?: BotPresence[];
  botName: string;
  createdAt?: number;
  items: TranscriptItem[];
  workView?: ChatView;
  connected: boolean;
  onResend: (message: ChatMessage) => void;
  onReference?: (message: ChatMessage) => void;
  sentRequest?: string;
  hasMore?: boolean;
  loadingEarlier?: boolean;
  earlierError?: string;
  onEarlier?: () => Promise<void>;
  target?: MessageTarget;
  obscured?: boolean;
  readingHistory?: boolean;
  onLatest?: () => void;
  hasNewer?: boolean;
  loadingNewer?: boolean;
  newerError?: string;
  onNewer?: () => Promise<void>;
}) {
  const agent = use(WorkspaceMode) === "agent";
  const [project] = useState(transcriptState);
  const uiLanguage = useLocale();
  const items = useMemo(
    () =>
      agent && workView
        ? project(workView, receivedItems, true).items
        : receivedItems,
    [agent, workView, receivedItems, project],
  );
  const received = useMemo(
    () => ({
      items,
      ready,
      sentRequest,
      readingHistory,
      workView: agent ? workView : undefined,
    }),
    [items, ready, sentRequest, readingHistory, agent, workView],
  );
  const deferred = useDeferredValue(received);
  const shown =
    !deferred.ready ||
    deferred.sentRequest !== sentRequest ||
    deferred.readingHistory !== readingHistory ||
    target ||
    readingHistory ||
    (items.length > deferred.items.length &&
      items[0]?.id !== deferred.items[0]?.id)
      ? received
      : deferred;
  const working = ready && activity.length > 0;
  const transcript = useTranscript(
    shown.items,
    shown.ready,
    shown.sentRequest,
    working && !readingHistory,
    botId,
    target,
    chatKey,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: Work labels read the shared language store.
  const work = useMemo(
    () =>
      agent && shown.workView
        ? agentTimeline(shown.workView, shown.items)
        : undefined,
    [agent, shown.workView, shown.items, uiLanguage],
  );
  const seenWork = useRef<Set<string> | undefined>(undefined);
  useEffect(() => {
    if (!agent || !shown.ready) {
      seenWork.current = undefined;
      return;
    }
    const seen = new Set<string>();
    for (const group of [...(work?.groups.values() ?? [])]
      .flat()
      .concat(work?.trailing ?? []))
      for (const item of group.items)
        seen.add(`${group.turn.id}:${item.message.id}:${item.id}`);
    seenWork.current = seen;
  }, [agent, shown.ready, work]);
  const attention = useAttention();
  const read = useRef(attention?.read);
  read.current = attention?.read;
  const readRevision = attention?.revision;
  const viewport = transcript.viewport;
  useEffect(() => {
    const root = viewport.current;
    if (!root || !ready || obscured || readRevision === undefined) return;
    const visible = new Map<
      Element,
      { sessionId: number; messageId: string }
    >();
    const seen = new Set<string>();
    let timer: number | undefined;
    const collect = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (
          document.hidden ||
          !document.hasFocus() ||
          document.querySelector('[role="dialog"][aria-modal="true"]')
        )
          return;
        const messages = [...visible.values()].filter(
          (item) => !seen.has(`${item.sessionId}:${item.messageId}`),
        );
        for (const item of messages)
          seen.add(`${item.sessionId}:${item.messageId}`);
        if (messages.length)
          void read
            .current?.(
              chatRoute ??
                (chatKey?.startsWith("team:")
                  ? `team/${chatKey.slice(5)}`
                  : `bot/${botId}`),
              messages,
            )
            .then((saved) => {
              if (!saved)
                for (const item of messages)
                  seen.delete(`${item.sessionId}:${item.messageId}`);
            });
      }, 500);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const node = entry.target as HTMLElement;
          if (
            entry.isIntersecting &&
            entry.intersectionRatio >=
              Math.min(
                0.5,
                (root.clientHeight /
                  Math.max(1, entry.boundingClientRect.height)) *
                  0.5,
              )
          )
            visible.set(node, {
              sessionId: Number(node.dataset.sessionId),
              messageId: node.dataset.messageId ?? "",
            });
          else visible.delete(node);
        }
        collect();
      },
      { root, threshold: [0, 0.1, 0.25, 0.5, 1] },
    );
    const watched = new Set<Element>();
    const observe = () => {
      for (const node of watched)
        if (!root.contains(node)) {
          observer.unobserve(node);
          watched.delete(node);
          visible.delete(node);
        }
      for (const node of root.querySelectorAll<HTMLElement>(
        '[data-incoming="true"]',
      ))
        if (!watched.has(node)) {
          watched.add(node);
          observer.observe(node);
        }
    };
    observe();
    const changes = new MutationObserver(observe);
    changes.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-incoming"],
    });
    window.addEventListener("focus", collect);
    document.addEventListener("visibilitychange", collect);
    return () => {
      observer.disconnect();
      changes.disconnect();
      clearTimeout(timer);
      window.removeEventListener("focus", collect);
      document.removeEventListener("visibilitychange", collect);
    };
  }, [ready, obscured, viewport, botId, chatKey, chatRoute, readRevision]);
  const motion =
    !transcript.initialized || !transcript.atBottom || document.hidden
      ? { default: "none" }
      : { enter: "chat-enter", update: "chat-layout", exit: "chat-exit" };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Date labels read the shared language store.
  const separators = useMemo(() => {
    const separators = new Map<string, { at: number; label: string }>();
    let previousAt: number | undefined;
    for (const item of shown.items) {
      if (item.kind !== "message") continue;
      const at = item.message.timestamp;
      const label = timeBreak(previousAt, at);
      if (label !== null && at !== undefined)
        separators.set(`${item.kind}:${item.id}`, { at, label });
      if (at !== undefined && Number.isFinite(at)) previousAt = at;
    }
    return separators;
  }, [shown.items, uiLanguage]);
  const activityBot = (item: Pick<WorkActivity, "author" | "botId">) =>
    bots?.find((bot) => bot.id === (item.author?.botId ?? item.botId)) ??
    (item.author
      ? {
          id: item.author.botId as Bot["id"],
          name: item.author.name,
          avatar: item.author.avatar,
        }
      : bot);
  const renderWork = (group: AgentWorkGroup) => (
    <AgentTurnWork
      key={group.id}
      group={group}
      botId={botId}
      bot={activityBot(group.turn)}
      connected={connected}
      seen={
        !readingHistory && transcript.atLatest ? seenWork.current : undefined
      }
    />
  );
  return (
    <div className="transcript-pane">
      <ScrollArea
        className="transcript-scroll"
        viewportClassName="transcript"
        viewportRef={transcript.viewport}
        onScrollCapture={(event) => {
          if (event.target === transcript.viewport.current)
            transcript.onScroll();
        }}
      >
        {!shown.ready ? (
          <Loading label={chatCopy.loading} />
        ) : (
          !shown.items.length &&
          createdAt !== undefined && (
            <div className="conversation-time">
              <time
                dateTime={new Date(createdAt).toISOString()}
                title={t("创建时间")}
              >
                {timeBreak(undefined, createdAt)}
              </time>
            </div>
          )
        )}
        <div
          className="messages"
          ref={transcript.content}
          role="log"
          aria-label={chatCopy.history}
          aria-live="off"
          onClickCapture={(event) => {
            const trigger =
              event.target instanceof Element
                ? event.target.closest<HTMLElement>(
                    ".agent-turn-work .disclosure-heading",
                  )
                : null;
            if (trigger) transcript.keepPosition(trigger);
          }}
        >
          {(transcript.hasEarlier || hasMore) && (
            <Button
              className="history-page"
              variant="ghost"
              size="small"
              pending={loadingEarlier}
              onClick={() =>
                void transcript.loadEarlier(
                  transcript.hasEarlier ? undefined : onEarlier,
                )
              }
            >
              {earlierError ? t("重试读取历史消息") : chatCopy.earlier}
            </Button>
          )}
          {earlierError && (
            <p className="history-error" role="alert">
              {earlierError}
            </p>
          )}
          {shown.ready && [
            ...transcript.visible.flatMap((item) => {
              const key = `${item.kind}:${item.id}`;
              const separator = separators.get(key);
              const runs = work?.groups.get(key) ?? [];
              const summaries = (after: boolean) =>
                runs.filter((run) => run.after === after).map(renderWork);
              const row = (
                <MessageRow
                  key={key}
                  item={item}
                  botId={botId}
                  botName={botName}
                  bots={bots}
                  onResend={onResend}
                  onReference={onReference}
                  final={work?.final.has(item.id)}
                />
              );
              return [
                ...(separator
                  ? [
                      <div className="conversation-time" key={`time:${key}`}>
                        <time dateTime={new Date(separator.at).toISOString()}>
                          {separator.label}
                        </time>
                      </div>,
                    ]
                  : []),
                ...summaries(false),
                agent ? (
                  row
                ) : (
                  <ViewTransition key={key} {...motion}>
                    {row}
                  </ViewTransition>
                ),
                ...summaries(true),
              ];
            }),
            ...(!readingHistory && transcript.atLatest
              ? (work?.trailing.map(renderWork) ?? [])
              : []),
          ]}
          {(!transcript.atLatest || hasNewer) && (
            <Button
              className="history-page"
              variant="ghost"
              size="small"
              pending={loadingNewer}
              onClick={() =>
                void transcript.loadNewer(
                  transcript.atLatest ? onNewer : undefined,
                )
              }
            >
              {newerError ? t("重试读取历史消息") : t("查看较新的消息")}
            </Button>
          )}
          {newerError && (
            <p className="history-error" role="alert">
              {newerError}
            </p>
          )}
          {working &&
            !agent &&
            !readingHistory &&
            transcript.atLatest &&
            activity.map((item) => {
              const actor = activityBot(item);
              return (
                <ViewTransition key={item.id} {...motion}>
                  <WorkingPresence
                    bot={actor}
                    activity={item}
                    showName={Boolean(item.author) || actor.id !== bot.id}
                  />
                </ViewTransition>
              );
            })}
          <p className="sr-only" role="status">
            {!busy && shown.items.length ? chatCopy.complete : ""}
          </p>
        </div>
      </ScrollArea>
      {(!transcript.atBottom || readingHistory) && (
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="return-latest"
          aria-label={transcript.unread ? chatCopy.newMessage : chatCopy.latest}
          title={chatCopy.latest}
          onClick={readingHistory ? onLatest : transcript.jumpToLatest}
        >
          <CaretDownIcon />
        </Button>
      )}
    </div>
  );
});
