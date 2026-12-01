import type { Attachment } from "@domos/agent/attachments";
import type { InputMaterials } from "@domos/agent/materials";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { chatActivity } from "../../../web/src/features/chat/activity-state.ts";
import type { MessageTarget } from "../../../web/src/features/chat/message-target.ts";
import { rejectionMessage } from "../../../web/src/features/chat/request-error.ts";
import { transcriptState } from "../../../web/src/features/chat/transcript-state.ts";
import type {
  useChat as ProductChat,
  SendInput,
} from "../../../web/src/features/chat/use-chat.ts";
import { receiveConversationFiles } from "../../../web/src/features/files/file-state.ts";
import { flushModelSettings } from "../../../web/src/features/models/model-state.ts";
import { client, observePreview, view } from "./client.ts";
import { teamView } from "./data.ts";

export function useChat(
  botId: number,
  _onModelRequired?: () => void,
  teamId?: string,
): ReturnType<typeof ProductChat> {
  const [store] = useState(() =>
    observePreview(() => (teamId ? (teamView ?? view(botId)) : view(botId))),
  );
  const current = useSyncExternalStore(store.subscribe, store.snapshot);
  const [project] = useState(transcriptState);
  const { items } = useMemo(() => project(current), [current, project]);
  const activity = useMemo(() => chatActivity(current), [current]);
  const [target, setTarget] = useState<MessageTarget>();
  const [sentRequest, setSentRequest] = useState<string>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => receiveConversationFiles(botId, current.messages),
    [botId, current.messages],
  );

  return {
    view: current,
    displayed: current,
    items,
    activity,
    connected: true,
    restoring: false,
    readingHistory: false,
    hasMore: false,
    hasNewer: false,
    loadingEarlier: false,
    loadingNewer: false,
    earlierError: undefined,
    newerError: undefined,
    target,
    sentRequest,
    sending,
    stopping: false,
    error,
    reconnect() {
      setError(null);
    },
    showLatest() {
      setTarget(undefined);
    },
    async loadEarlier() {},
    async loadNewer() {},
    async revealMessage(item) {
      const found = current.messages.some(
        (message) =>
          message.id === item.messageId &&
          (item.sessionId === undefined ||
            (message.sessionId ?? botId) === item.sessionId),
      );
      if (found) setTarget({ ...item });
      return found;
    },
    async send(
      input: SendInput,
      attachments?: Attachment[],
      materials?: InputMaterials,
    ) {
      setTarget(undefined);
      setSentRequest(input.requestId);
      setSending(true);
      setError(null);
      try {
        await flushModelSettings(botId);
        if (teamId)
          await client.teams.send({
            id: teamId,
            ...input,
            attachments: attachments?.map((file) => file.id) ?? [],
            ...materials,
          });
        else await client.send({ ...input, botId });
        return "accepted";
      } catch (cause) {
        const error = rejectionMessage(cause);
        setError(error ?? null);
        return error ? "rejected" : "unconfirmed";
      } finally {
        setSending(false);
      }
    },
    async stop(sessionId) {
      if (sessionId !== undefined) await client.stop({ botId: sessionId });
      else if (teamId) await client.teams.stop({ id: teamId });
      else await client.stop({ botId });
    },
  };
}

export function useChatPrefetch() {
  return (_id: number) => ({});
}
