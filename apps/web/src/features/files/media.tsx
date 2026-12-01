import type { Attachment } from "@domos/agent/attachments";
import { t, useLocale } from "@domos/ui/use-locale";
import { useEffect, useRef, useState } from "react";
import { fileUrl } from "./actions.ts";
import { fileSummary } from "./file-state.ts";

export default function MediaPreview({
  botId,
  file,
  kind,
}: {
  botId: number;
  file: Attachment;
  kind: "audio" | "video";
}) {
  useLocale();
  const player = useRef<HTMLMediaElement | null>(null);
  const [error, setError] = useState(false);
  const src = fileUrl(botId, file.id);
  const summary = fileSummary(botId, file);
  useEffect(() => {
    const media = player.current;
    if (!media) return;
    const onError = () => setError(true);
    const onMetadata = () => {
      if (Number.isFinite(media.duration)) {
        summary.receive({
          ...summary.snapshot().data,
          duration: media.duration,
        });
      }
    };
    media.addEventListener("error", onError);
    media.addEventListener("loadedmetadata", onMetadata);
    setError(false);
    media.src = src;
    return () => {
      media.removeEventListener("error", onError);
      media.removeEventListener("loadedmetadata", onMetadata);
      media.pause();
      media.removeAttribute("src");
      media.load();
    };
  }, [src, summary]);
  const properties = {
    className: "file-media",
    controls: true,
    preload: "metadata",
    "aria-label": file.name,
  };
  return (
    <div className="file-media-container">
      {kind === "audio" ? (
        <audio
          {...properties}
          ref={(node) => {
            player.current = node;
          }}
        />
      ) : (
        <video
          {...properties}
          ref={(node) => {
            player.current = node;
          }}
        />
      )}
      {error && (
        <p role="alert">
          {t("此文件的编码无法在当前播放器中播放。请另存为或使用系统打开。")}
        </p>
      )}
    </div>
  );
}
