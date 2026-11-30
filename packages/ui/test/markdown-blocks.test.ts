import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { expect, test } from "vitest";
import { markdownPlugins } from "../src/markdown-plugins.ts";
import { markdownBlocks } from "../src/web/markdown-blocks.ts";

test.each([
  "第一段。\n\n第二段。\n\n## 标题\n\n正文",
  "- first\n\n  second\n\n- third\n\nAfter list",
  "> quote\n>\n> second\n\nAfter quote",
  "```ts\nconst value = 1;\n\nvalue++;\n```\n\nDone",
  "  ```ts\n  value\ntext outside\n\nnext",
  "| A | B |\n| - | - |\n| 1 | 2 |\n\nDone",
  "[link][target]\n\n[target]: https://example.com",
  "[link][target]\n\n[target\n]: https://example.com",
  "note[^1]\n\n[^1]: explanation",
  "<div>\n\ninside\n\n</div>",
  "First\nline\n---\n\nNext",
  "**烟酰胺（维生素 B3）**帮助。\n\n最后。",
  "First\r\n\r\nSecond",
])("streamed Markdown blocks preserve whole-document markup: %s", (source) => {
  const render = (text: string) =>
    renderToStaticMarkup(
      createElement(
        Markdown,
        { remarkPlugins: markdownPlugins, skipHtml: true },
        text,
      ),
    );
  const parts = markdownBlocks(source);
  expect(parts.join("")).toBe(source);
  expect(parts.map(render).join("\n")).toBe(render(source));
});

test("finished blocks remain stable while a fenced tail grows", () => {
  const prefix = "## Report\n\nFinished paragraph.\n\n";
  const first = markdownBlocks(`${prefix}\`\`\`ts\nconst`);
  const second = markdownBlocks(
    `${prefix}\`\`\`ts\nconst value = 1;\n\`\`\`\n\nDone`,
  );
  expect(first.slice(0, -1)).toEqual(second.slice(0, 2));
  expect(first).toHaveLength(3);
});
