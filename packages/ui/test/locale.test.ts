import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  activateLanguage,
  dateTimeFormat,
  languagePreference,
  languages,
  locale,
  numberFormat,
  resolveLanguage,
  t,
  translate,
} from "../src/locale.ts";
import de from "../src/locales/de.ts";
import en from "../src/locales/en.ts";
import es from "../src/locales/es.ts";
import fr from "../src/locales/fr.ts";
import ja from "../src/locales/ja.ts";
import ko from "../src/locales/ko.ts";
import zhTW from "../src/locales/zh-TW.ts";

describe("application languages", () => {
  it("offers eight languages and distinguishes Chinese scripts", () => {
    expect(languages).toHaveLength(8);
    expect(resolveLanguage("system", ["zh-HK"])).toBe("zh-TW");
    expect(resolveLanguage("system", ["zh-Hant"])).toBe("zh-TW");
    expect(resolveLanguage("system", ["zh-Hans-HK"])).toBe("zh-CN");
    expect(resolveLanguage("system", ["zh-Hant-CN"])).toBe("zh-TW");
    expect(resolveLanguage("system", ["zh-SG"])).toBe("zh-CN");
    expect(resolveLanguage("system", ["pt-BR", "de-AT"])).toBe("de");
    expect(resolveLanguage("system", ["ar"])).toBe("en");
    expect(resolveLanguage("ja", ["en-US"])).toBe("ja");
  });

  it("formats whole messages and preserves original variable content", () => {
    const catalog = { "为 {0} 新建会话": "New conversation for {0}" };
    expect(translate(catalog, "为 {0} 新建会话", ["测试 {1} <Bot>"])).toBe(
      "New conversation for 测试 {1} <Bot>",
    );
    expect(translate(catalog, "原始消息 {0}", ["$&"])).toBe("原始消息 $&");
  });

  it("retains the latest selection and formats with its locale", async () => {
    expect(languagePreference("invalid")).toBe("system");
    expect(
      await Promise.all([activateLanguage("ja"), activateLanguage("de")]),
    ).toEqual([false, true]);
    expect(locale.language()).toBe("de");
    expect(t("应用语言")).toBe("Sprache");
    expect(t("未收录的原始文本")).toBe("未收录的原始文本");
    expect(numberFormat().format(1234.5)).toBe("1.234,5");
    expect(dateTimeFormat({ month: "long" }).resolvedOptions().locale).toBe(
      "de",
    );
    expect(numberFormat()).toBe(numberFormat());
    await activateLanguage("zh-CN");
    expect(t("应用语言")).toBe("应用语言");
  });

  it("covers interface messages and preserves every interpolation parameter", async () => {
    const catalogs = [en, zhTW, es, fr, de, ja, ko] as const;
    const parameters = (text: string) =>
      [...text.matchAll(/\{\d+\}/g)].map((match) => match[0]).sort();
    for (const catalog of catalogs) {
      expect(Object.keys(catalog).sort()).toEqual(Object.keys(en).sort());
      for (const [source, translated] of Object.entries(catalog)) {
        expect(translated.trim(), source).not.toBe("");
        expect(parameters(translated), source).toEqual(parameters(source));
      }
    }
    for (const root of [
      "apps/web/src",
      "apps/desktop/src",
      "packages/ui/src/web",
    ]) {
      for (const name of await readdir(root, { recursive: true })) {
        if (!/\.(?:tsx?|cjs)$/.test(name)) continue;
        const source = await readFile(join(root, name), "utf8");
        for (const match of source.matchAll(/\bt\(("(?:[^"\\]|\\.)*")/g)) {
          const key: string = JSON.parse(match[1] ?? '""');
          expect(Object.hasOwn(en, key), `${root}/${name}: ${key}`).toBe(true);
        }
      }
    }
  });
});
