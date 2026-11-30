import type { ChatMessage } from "@domos/agent/messages";
import { Loading } from "@domos/ui/loading";
import { t, useLocale } from "@domos/ui/use-locale";
import { type ReactNode, useEffect, useState } from "react";
import { client } from "../../client.ts";
import { MessageContent } from "./message-content.tsx";

export function MessageDetail({
  botId,
  message,
  children,
}: {
  botId: number;
  message: ChatMessage;
  children?: (message: ChatMessage) => ReactNode;
}) {
  useLocale();
  const [detail, setDetail] = useState<ChatMessage>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!message.detail) return;
    setError(false);
    setDetail(undefined);
    const controller = new AbortController();
    void client
      .message(
        { botId, id: message.id, cursor: message.cursor },
        { signal: controller.signal },
      )
      .then(
        (value) => {
          if (value) setDetail(value);
          else setError(true);
        },
        () => {
          if (!controller.signal.aborted) setError(true);
        },
      );
    return () => controller.abort();
  }, [botId, message]);
  if (error) return <p role="alert">{t("记录读取失败，请重新打开。")}</p>;
  if (message.detail && !detail)
    return <Loading label={t("正在读取记录")} inline />;
  if (children) return children(detail ?? message);
  return (
    <MessageContent
      content={(detail ?? message).content}
      materials={(detail ?? message).materials}
      user={message.role === "user"}
    />
  );
}
