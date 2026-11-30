export const languages = [
  { id: "zh-CN", name: "简体中文" },
  { id: "zh-TW", name: "繁體中文" },
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
  { id: "fr", name: "Français" },
  { id: "de", name: "Deutsch" },
  { id: "ja", name: "日本語" },
  { id: "ko", name: "한국어" },
] as const;

export type Language = (typeof languages)[number]["id"];
export type LanguagePreference = Language | "system";
export type Catalog = Readonly<Record<string, string>>;

export function languagePreference(value: unknown): LanguagePreference {
  return languages.some((item) => item.id === value)
    ? (value as Language)
    : "system";
}

export function resolveLanguage(
  preference: LanguagePreference,
  system: readonly string[],
): Language {
  if (preference !== "system") return preference;
  for (const raw of system) {
    const tag = raw.toLowerCase().replaceAll("_", "-");
    if (/^zh(?:-|$)/.test(tag))
      return tag.split("-").includes("hans")
        ? "zh-CN"
        : /(?:hant|tw|hk|mo)(?:-|$)/.test(tag)
          ? "zh-TW"
          : "zh-CN";
    const match = languages.find((item) => item.id === tag.split("-")[0]);
    if (match) return match.id;
  }
  return "en";
}

export function translate(
  catalog: Catalog,
  message: string,
  values: readonly unknown[] = [],
) {
  return (catalog[message] ?? message).replace(/\{(\d+)\}/g, (token, index) =>
    Number(index) < values.length ? String(values[Number(index)]) : token,
  );
}

const loaders = {
  "zh-TW": () => import("./locales/zh-TW.ts"),
  en: () => import("./locales/en.ts"),
  es: () => import("./locales/es.ts"),
  fr: () => import("./locales/fr.ts"),
  de: () => import("./locales/de.ts"),
  ja: () => import("./locales/ja.ts"),
  ko: () => import("./locales/ko.ts"),
};
let language: Language = "zh-CN";
let catalog: Catalog = {};
let request = 0;
const listeners = new Set<() => void>();
const dates = new Map<string, Intl.DateTimeFormat>();
const numbers = new Map<string, Intl.NumberFormat>();

export function dateTimeFormat(options: Intl.DateTimeFormatOptions = {}) {
  const key = `${language}:${JSON.stringify(options)}`;
  let formatter = dates.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, options);
    const oldest = dates.keys().next().value;
    if (dates.size >= 128 && oldest !== undefined) dates.delete(oldest);
    dates.set(key, formatter);
  }
  return formatter;
}

export function numberFormat(options: Intl.NumberFormatOptions = {}) {
  const key = `${language}:${JSON.stringify(options)}`;
  let formatter = numbers.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(language, options);
    const oldest = numbers.keys().next().value;
    if (numbers.size >= 128 && oldest !== undefined) numbers.delete(oldest);
    numbers.set(key, formatter);
  }
  return formatter;
}

export const locale = {
  language: () => language,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export async function activateLanguage(next: Language) {
  const current = ++request;
  const [english, selected] =
    next === "zh-CN"
      ? [{ default: {} }, { default: {} }]
      : await Promise.all([loaders.en(), loaders[next]()]);
  if (current !== request) return false;
  language = next;
  catalog = { ...english.default, ...selected.default };
  for (const listener of listeners) listener();
  return true;
}

export function t(message: string, values: readonly unknown[] = []) {
  return translate(language === "zh-CN" ? {} : catalog, message, values);
}
