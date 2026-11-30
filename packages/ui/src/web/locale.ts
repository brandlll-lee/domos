import { useSyncExternalStore } from "react";
import { locale } from "../locale.ts";

export { t } from "../locale.ts";

export function useLocale() {
  return useSyncExternalStore(
    locale.subscribe,
    locale.language,
    locale.language,
  );
}
