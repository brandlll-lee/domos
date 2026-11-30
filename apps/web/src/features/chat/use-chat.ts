import type { Attachment } from "@domos/agent/attachments";
import type { InputMaterials, MaterialSelection } from "@domos/agent/materials";
import type { ChatMessage } from "@domos/agent/messages";
import type { TranscriptItem } from "@domos/agent/transcript";
import type { ChatView } from "@domos/agent/view";
import { t, useLocale } from "@domos/ui/use-locale";
import { ORPCError } from "@orpc/client";
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { client } from "../../client.ts";
import { useConnection } from "../connection.ts";
import { receiveConversationFiles } from "../files/file-state.ts";
import { flushModelSettings } from "../models/model-state.ts";
import { chatActivity } from "./activity-state.ts";
import { chatState, clearChatState, retained } from "./chat-state.ts";
import { chatCopy } from "./copy.ts";
import type { MessageTarget } from "./message-target.ts";
import { readingPosition } from "./reading-position.ts";
import { rejectionMessage } from "./request-error.ts";
import { mergeChatMessages, transcriptState } from "./transcript-state.ts";

export type SendInput = MaterialSelection & {
  text: string;
  requestId: string;
  attachments?: string[];
};

export { clearChatState } from "./chat-state.ts";

window.addEventListener("domos:pair", () => clearChatState());
window.addEventListener("domos:computer", () => clearChatState());
export function prefetchChat(botId: number) {
  if (retained.has(String(botId))) return;
  const position = readingPosition(String(botId));
  if (position && !position.following) return;
  const store = chatState(botId);
  void client
    .get({ botId }, { signal: store.controller.signal })
    .then((view) => {
      if (retained.get(String(botId)) === store && !store.snapshot().view)
        store.update({ view });
    })
    .catch(() => {
      if (
        retained.get(String(botId)) === store &&
        !store.snapshot().view &&
        !store.observed()
      )
        retained.delete(String(botId));
    });
}

export function useChatPrefetch() {
  useLocale();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (id: number) => {
    const start = () => {
      cancel();
      prefetchChat(id);
    };
    return {
      onPointerEnter: (event: PointerEvent) => {
        cancel();
        if (event.pointerType === "mouse")
          timer.current = setTimeout(start, 150);
      },
      onPointerLeave: cancel,
      onPointerDown: start,
      onFocus: start,
    };
  };
}

export function useChat(
  botId: number,
  onModelRequired?: () => void,
  teamId?: string,
) {
  const uiLanguage = useLocale();
  const [store] = useState(() => chatState(botId, teamId));
  const [restore] = useState(() => {
    const position = readingPosition(teamId ? `team:${teamId}` : String(botId));
    return position &&
      !position.following &&
      !store
        .snapshot()
        .view?.messages.some((message) => message.cursor === position.cursor)
      ? position
      : undefined;
  });
  const [restoring, setRestoring] = useState(
    Boolean(restore && !restore.following),
  );
  const { view, outgoing, sentRequest, sending, error, history, target } =
    useSyncExternalStore(store.subscribe, store.snapshot);
  const current = useRef<ChatView | null>(view);
  current.current ??= view;
  const setView = useCallback(
    (view: ChatView) => store.update({ view }),
    [store],
  );
  const setError = useCallback(
    (error: string | null) => store.update({ error }),
    [store],
  );
  const setSending = (sending: boolean) => store.update({ sending });
  const setSentRequest = (sentRequest: string) => store.update({ sentRequest });
  const setOutgoing = (update: (items: TranscriptItem[]) => TranscriptItem[]) =>
    store.update({ outgoing: update(store.snapshot().outgoing) });
  const connection = useConnection();
  const [connected, setConnected] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState<string>();
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [newerError, setNewerError] = useState<string>();
  const earlierRequest = useRef<AbortController | null>(null);
  const revealRequest = useRef<AbortController | null>(null);
  const [project] = useState(transcriptState);
  const displayed = history ?? view;
  const displayedOutgoing = history ? undefined : outgoing;
  const { items } = useMemo(
    () =>
      displayed
        ? project(displayed, displayedOutgoing)
        : { items: displayedOutgoing ?? [] },
    [displayed, displayedOutgoing, project],
  );

  useEffect(() => {
    if (!restore || restore.following) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(30_000),
    ]);
    void (async () => {
      try {
        const page = teamId
          ? await client.teams.get(
              { id: teamId, around: restore.cursor },
              { signal },
            )
          : await client.get({ botId, around: restore.cursor }, { signal });
        signal.throwIfAborted();
        store.update({ history: page });
      } catch {
        if (!controller.signal.aborted)
          setError(t("阅读位置恢复失败，请重试。"));
      } finally {
        if (!controller.signal.aborted) setRestoring(false);
      }
    })();
    return () => controller.abort();
  }, [restore, botId, teamId, store, setError]);

  useEffect(() => {
    if (connectionAttempt > 0) setError(null);
    const controller = new AbortController();
    let pending: ChatView | undefined;
    let frame: number | undefined;
    const flush = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      if (!pending || controller.signal.aborted) return;
      const next = pending;
      pending = undefined;
      const view = current.current ?? next;
      const pendingRequest = store.snapshot().pendingRequest;
      if (
        pendingRequest &&
        (view.activeTurnId || !view.busy) &&
        view.messages.some((message) => message.requestId === pendingRequest)
      )
        store.update({ view, pendingRequest: undefined });
      else setView(view);
      setConnected(true);
    };
    const visible = () => {
      if (!document.hidden) flush();
    };
    document.addEventListener("visibilitychange", visible);
    void (async () => {
      try {
        const events = teamId
          ? await client.teams.changes(
              { id: teamId },
              {
                signal: controller.signal,
                context: {
                  retry: Number.POSITIVE_INFINITY,
                  onRetry: () => {
                    if (!controller.signal.aborted) setConnected(false);
                  },
                },
              },
            )
          : await client.changes(
              { botId },
              {
                signal: controller.signal,
                context: {
                  retry: Number.POSITIVE_INFINITY,
                  onRetry: () => {
                    if (!controller.signal.aborted) setConnected(false);
                  },
                },
              },
            );
        for await (const event of events) {
          if (controller.signal.aborted) return;
          const previous = current.current;
          let next: ChatView;
          if (event.type === "snapshot") {
            const first = event.view.messages.find((message) => message.cursor);
            const [entry = 0, index = 0] =
              first?.cursor?.split(":").map(Number) ?? [];
            const earlier =
              previous?.messages.filter((message) => {
                const [oldEntry = 0, oldIndex = 0] =
                  message.cursor?.split(":").map(Number) ?? [];
                return (
                  oldEntry > 0 &&
                  (oldEntry < entry || (oldEntry === entry && oldIndex < index))
                );
              }) ?? [];
            next = {
              ...event.view,
              ...(earlier.length ? { before: previous?.before } : {}),
              messages: mergeChatMessages(earlier, event.view.messages),
            };
          } else if (previous) {
            next = {
              ...previous,
              ...event.state,
              messages: mergeChatMessages(
                previous.messages,
                event.messages,
                event.removed,
              ),
            };
          } else continue;
          next.runs = [
            ...new Map(
              [...(previous?.runs ?? []), ...(next.runs ?? [])].map((run) => [
                run.turnId,
                run,
              ]),
            ).values(),
          ];
          receiveConversationFiles(botId, next.messages);
          current.current = next;
          pending = next;
          if (document.hidden) {
            if (!next.busy || next.approvals?.length) flush();
          } else if (frame === undefined) frame = requestAnimationFrame(flush);
        }
      } catch {
        if (!controller.signal.aborted) setError(chatCopy.errors.connect);
      } finally {
        if (!controller.signal.aborted) {
          flush();
          setConnected(false);
        }
      }
    })();
    return () => {
      if (current.current) store.update({ view: current.current });
      store.trim();
      controller.abort();
      earlierRequest.current?.abort();
      revealRequest.current?.abort();
      if (frame !== undefined) cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [botId, store, setView, setError, teamId, connectionAttempt]);

  const loadPage = useCallback(
    async (direction: "before" | "after") => {
      const history = store.snapshot().history;
      const cursor = (history ?? current.current)?.[direction];
      if (!cursor || earlierRequest.current) return;
      const controller = new AbortController();
      earlierRequest.current = controller;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(30_000),
      ]);
      const setLoading =
        direction === "before" ? setLoadingEarlier : setLoadingNewer;
      const setReadError =
        direction === "before" ? setEarlierError : setNewerError;
      setLoading(true);
      setReadError(undefined);
      try {
        const page = teamId
          ? await client.teams.get(
              { id: teamId, [direction]: cursor },
              { signal },
            )
          : await client.get({ botId, [direction]: cursor }, { signal });
        signal.throwIfAborted();
        if (store.snapshot().history !== history) return;
        const view = history ?? current.current;
        if (!view || view[direction] !== cursor) return;
        const next = {
          ...view,
          [direction]: page[direction],
          runs: [
            ...new Map(
              [...(page.runs ?? []), ...(view.runs ?? [])].map((run) => [
                run.turnId,
                run,
              ]),
            ).values(),
          ],
          messages: mergeChatMessages(page.messages, view.messages),
        };
        if (history) store.update({ history: next });
        else {
          current.current = next;
          setView(next);
        }
      } catch {
        if (!controller.signal.aborted)
          setReadError(
            signal.aborted
              ? t("历史消息读取超时，请重试。")
              : t("历史消息读取失败，请重试。"),
          );
      } finally {
        if (earlierRequest.current === controller) {
          earlierRequest.current = null;
          if (!controller.signal.aborted) setLoading(false);
        }
      }
    },
    [botId, teamId, store, setView],
  );
  const loadEarlier = useCallback(() => loadPage("before"), [loadPage]);
  const loadNewer = useCallback(() => loadPage("after"), [loadPage]);
  const showLatest = useCallback(() => {
    revealRequest.current?.abort();
    earlierRequest.current?.abort();
    earlierRequest.current = null;
    setLoadingEarlier(false);
    setLoadingNewer(false);
    setEarlierError(undefined);
    setNewerError(undefined);
    store.update({ history: undefined, target: undefined });
  }, [store]);

  async function send(
    input: SendInput,
    attachments?: Attachment[],
    materials?: InputMaterials,
  ) {
    showLatest();
    setSentRequest(input.requestId);
    store.update({ pendingRequest: input.requestId });
    setSending(true);
    setError(null);
    setOutgoing((current) => [
      ...current.filter(
        (item) =>
          item.id !== input.requestId &&
          !view?.messages.some((message) => message.requestId === item.id),
      ),
      {
        kind: "message",
        id: input.requestId,
        message: {
          id: input.requestId,
          requestId: input.requestId,
          role: "user",
          content: [{ type: "text", text: input.text, key: input.requestId }],
          stopped: false,
          timestamp: Date.now(),
          attachments,
          materials,
        },
      },
    ]);
    try {
      try {
        await flushModelSettings(botId);
      } catch (cause) {
        throw new ORPCError("BAD_REQUEST", {
          message:
            cause instanceof Error ? cause.message : t("模型配置保存失败。"),
        });
      }
      if (teamId)
        await client.teams.send({
          id: teamId,
          ...input,
          attachments: attachments?.map((file) => file.id) ?? [],
          skills: materials?.skills ?? [],
          context: materials?.context ?? [],
          mcp: materials?.mcp ?? [],
          bots: materials?.bots ?? [],
        });
      else await client.send({ ...input, botId });
      return "accepted" as const;
    } catch (cause) {
      if (store.snapshot().pendingRequest === input.requestId)
        store.update({ pendingRequest: undefined });
      if (cause instanceof ORPCError && cause.code === "PRECONDITION_FAILED")
        onModelRequired?.();
      const message = rejectionMessage(cause);
      if (message)
        setOutgoing((current) =>
          current.filter((item) => item.id !== input.requestId),
        );
      setError(message ?? null);
      return message ? ("rejected" as const) : ("unconfirmed" as const);
    } finally {
      setSending(false);
    }
  }

  async function stop(sessionId?: number) {
    store.update({ pendingRequest: undefined });
    setStopping(true);
    setError(null);
    try {
      if (sessionId !== undefined) await client.stop({ botId: sessionId });
      else if (teamId) await client.teams.stop({ id: teamId });
      else await client.stop({ botId });
    } catch {
      setError(chatCopy.errors.stop);
    } finally {
      setStopping(false);
    }
  }

  const activity = // biome-ignore lint/correctness/useExhaustiveDependencies: Work labels read the shared language store.
    useMemo(() => {
      const current = chatActivity(view);
      return stopping
        ? current.map((item) => ({
            ...item,
            label: t("正在停止"),
            working: false,
          }))
        : current;
    }, [view, stopping, uiLanguage]);
  return {
    activity:
      connected && (!connection.service || connection.service === "ready")
        ? activity
        : [],
    async revealMessage(item: MessageTarget) {
      revealRequest.current?.abort();
      const loaded = store.snapshot().history ?? current.current;
      const matches = (message: ChatMessage) =>
        message.id === item.messageId &&
        (item.sessionId === undefined ||
          (message.sessionId ?? botId) === item.sessionId);
      if (loaded?.messages.some(matches)) {
        store.update({ target: { ...item } });
        return true;
      }
      if (!item.cursor) throw new Error(t("原消息位置不可用，请刷新后重试。"));
      const controller = new AbortController();
      revealRequest.current = controller;
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(30_000),
      ]);
      try {
        const page = teamId
          ? await client.teams.get(
              { id: teamId, around: item.cursor },
              { signal },
            )
          : await client.get({ botId, around: item.cursor }, { signal });
        signal.throwIfAborted();
        if (!page.messages.some(matches)) throw new Error(t("原消息不存在。"));
        earlierRequest.current?.abort();
        earlierRequest.current = null;
        setLoadingEarlier(false);
        setLoadingNewer(false);
        setEarlierError(undefined);
        setNewerError(undefined);
        store.update({ history: page, target: { ...item } });
        return true;
      } catch (cause) {
        if (controller.signal.aborted) return false;
        throw new Error(
          signal.aborted
            ? t("原消息读取超时，请重试。")
            : cause instanceof Error
              ? cause.message
              : t("原消息读取失败，请重试。"),
        );
      } finally {
        if (revealRequest.current === controller) revealRequest.current = null;
      }
    },
    reconnect() {
      setConnectionAttempt((value) => value + 1);
    },
    view,
    displayed,
    restoring,
    items,
    target,
    readingHistory: Boolean(history),
    hasMore: Boolean((history ?? view)?.before),
    hasNewer: Boolean(history?.after),
    showLatest,
    loadNewer,
    loadingNewer,
    newerError,
    sentRequest,
    connected:
      connected && (!connection.service || connection.service === "ready"),
    error,
    sending,
    stopping:
      stopping ||
      view?.runs?.some(
        (run) => run.turnId === view.activeTurnId && run.status === "stopping",
      ) ||
      false,
    send,
    stop,
    loadEarlier,
    loadingEarlier,
    earlierError,
  };
}
