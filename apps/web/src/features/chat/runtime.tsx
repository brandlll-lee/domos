import type { EngineRuntimeState } from "@domos/agent/harness/types";
import { Button } from "@domos/ui/controls";
import { t, useLocale } from "@domos/ui/use-locale";

export function RuntimeStatus({
  state,
  onDraft,
}: {
  state?: EngineRuntimeState;
  onDraft: (text: string) => void;
}) {
  useLocale();
  return state?.editorText !== undefined ? (
    <Button
      size="small"
      variant="secondary"
      onClick={() => onDraft(state.editorText ?? "")}
    >
      {t("使用扩展草稿")}
    </Button>
  ) : null;
}
