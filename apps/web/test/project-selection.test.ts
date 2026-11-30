import { expect, test } from "vitest";
import { highlightProject } from "../src/features/files/project-highlight.ts";
import {
  projectLink,
  projectReference,
} from "../src/features/files/project-selection.ts";

const file = {
  path: "src/login.ts",
  directory: "/project",
  computerId: "work",
  text: "const 标题 = '😀';\r\n  return 标题;\r\n",
  scope: "work",
  size: 50,
  version: "v1",
  truncated: false,
};

test("code references retain exact CRLF, Unicode and partial-line selections", () => {
  const start = file.text.indexOf("标题");
  const end = file.text.indexOf("return") + 6;
  const reference = projectReference(file, start, end);
  expect(reference?.label).toBe("src/login.ts:1:7–2:9");
  expect(reference?.text).toContain(file.text.slice(start, end));
  expect(reference?.text).toContain('"directory":"/project"');
  expect(projectReference(file, end, start)).toEqual(reference);
  expect(projectReference(file, 2, 2)).toBeNull();
});

test("code references reject an oversized selection and retain a quoted source snapshot", () => {
  expect(() =>
    projectReference({ ...file, text: "x".repeat(17000) }, 0, 17000),
  ).toThrow();
  const reference = projectReference(file, 0, 5);
  expect(reference?.text).toContain("const");
  expect(projectReference({ ...file, text: "new code" }, 0, 3)?.text).not.toBe(
    reference?.text,
  );
});

test("project links retain source locations and leave website navigation intact", () => {
  expect(projectLink("src/main.ts#L12")).toEqual({
    path: "src/main.ts",
    line: 12,
  });
  expect(projectLink("F:\\project\\main.ts:8")).toEqual({
    path: "F:\\project\\main.ts",
    line: 8,
  });
  expect(projectLink("file:///F:/project/main.ts#L4")).toEqual({
    path: "F:/project/main.ts",
    line: 4,
  });
  for (const href of [
    "https://example.com/src/main.ts",
    "mailto:dev@example.com",
    "//example.com",
    "#section",
  ])
    expect(projectLink(href)).toBeNull();
});

test("source highlighting escapes HTML without changing source text", () => {
  const html = highlightProject(
    "main.ts",
    'const value = "<img src=x onerror=alert(1)>";',
  );
  expect(html).toContain("&lt;img");
  expect(html).not.toContain("<img");
});
