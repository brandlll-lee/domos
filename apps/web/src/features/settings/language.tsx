import {
  activateLanguage,
  type LanguagePreference,
  languagePreference,
  languages,
  locale,
  resolveLanguage,
} from "@domos/ui/locale";
import { ChoicePicker } from "@domos/ui/picker";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";

const storageKey = "domos:language:v1";
const LanguageContext = createContext<{
  preference: LanguagePreference;
  select: (value: LanguagePreference) => Promise<void>;
  pending: boolean;
  error: string;
} | null>(null);

async function apply(preference: LanguagePreference) {
  if (
    !(await activateLanguage(resolveLanguage(preference, navigator.languages)))
  )
    return false;
  document.documentElement.lang = locale.language();
  document.documentElement.dir = "ltr";
  return true;
}

export async function initializeLanguage(): Promise<LanguagePreference> {
  let preference: LanguagePreference = "system";
  try {
    const saved = localStorage.getItem(storageKey);
    const installed = Object.keys(localStorage).some((key) =>
      key.startsWith("domos:"),
    );
    preference = saved
      ? languagePreference(saved)
      : installed
        ? "zh-CN"
        : "system";
    if (window.domosDesktop) {
      const result = await window.domosDesktop.language();
      if (result.ok && result.value)
        preference = languagePreference(result.value.preference);
    }
    localStorage.setItem(storageKey, preference);
  } catch {}
  try {
    await apply(preference);
  } catch {
    await apply("zh-CN");
  }
  return preference;
}

export function LanguageProvider({
  initialPreference,
  children,
}: {
  initialPreference: LanguagePreference;
  children: ReactNode;
}) {
  const [preference, setPreference] = useState(initialPreference);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function select(next: LanguagePreference) {
    setPending(true);
    setError("");
    try {
      if (window.domosDesktop) {
        const result = await window.domosDesktop.language(next);
        if (!result.ok) throw new Error(result.error);
      }
      if (!(await apply(next))) return;
      setPreference(next);
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        setError("语言已应用，但未能保存。");
      }
    } catch {
      setError("语言加载失败。请重试。");
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    const sync = (next: LanguagePreference) => {
      void apply(next).then(
        (applied) => {
          if (!applied) return;
          setPreference(next);
          setError("");
        },
        () => setError("语言加载失败。请重试。"),
      );
    };
    const stored = (event: StorageEvent) => {
      if (event.key === storageKey) sync(languagePreference(event.newValue));
    };
    const native = (event: Event) =>
      sync(languagePreference((event as CustomEvent).detail));
    const system = () => {
      if (preference === "system") sync(preference);
    };
    window.addEventListener("storage", stored);
    window.addEventListener("domos:language", native);
    window.addEventListener("languagechange", system);
    return () => {
      window.removeEventListener("storage", stored);
      window.removeEventListener("domos:language", native);
      window.removeEventListener("languagechange", system);
    };
  }, [preference]);

  return (
    <LanguageContext value={{ preference, select, pending, error }}>
      {children}
    </LanguageContext>
  );
}

export function LanguagePicker() {
  useLocale();
  const state = useContext(LanguageContext);
  if (!state) return null;
  return (
    <div className="appearance-picker">
      <ChoicePicker
        label={t("应用语言")}
        size="small"
        value={state.preference}
        disabled={state.pending}
        onValueChange={(value) => void state.select(languagePreference(value))}
        items={[
          { value: "system", label: t("跟随系统") },
          ...languages.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
      {state.error && <p role="alert">{t(state.error)}</p>}
    </div>
  );
}
