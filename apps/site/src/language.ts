import { useSyncExternalStore } from "react";
import { messages } from "./messages.ts";

export type Language = "zh-CN" | "en";
const preference =
  new URLSearchParams(location.search).get("lang") ??
  localStorage.getItem("domos:site-language");
let language: Language =
  preference === "zh-CN" || preference === "en"
    ? preference
    : navigator.language.startsWith("zh")
      ? "zh-CN"
      : "en";
const events = new EventTarget();
const subscribe = (update: () => void) => {
  events.addEventListener("change", update);
  return () => events.removeEventListener("change", update);
};
export const currentLanguage = () => language;
export const copy = (text: string) =>
  language === "en" ? (messages[text as keyof typeof messages] ?? text) : text;
export function setLanguage(value: Language) {
  language = value;
  localStorage.setItem("domos:site-language", value);
  const url = new URL(location.href);
  url.searchParams.set("lang", value);
  history.replaceState(null, "", url);
  document.documentElement.lang = value;
  events.dispatchEvent(new Event("change"));
}
export const useLanguage = () =>
  useSyncExternalStore(subscribe, currentLanguage);
document.documentElement.lang = language;
