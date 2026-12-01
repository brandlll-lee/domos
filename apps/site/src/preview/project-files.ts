import { copy } from "../language.ts";

export const projectFiles: Record<string, string> = {
  "README.md": copy("# Domos demo\n\n这个项目展示搜索筛选功能。\n"),
  "src/search.ts": `export function matches(title: string, query: string) {
  return title.toLocaleLowerCase()
    .includes(query.trim().toLocaleLowerCase());
}

export function search<T extends { title: string }>(
  items: readonly T[],
  query: string,
): T[] {
  return items.filter(item => matches(item.title, query));
}
`,
  "src/search.test.ts": `import { describe, expect, it } from "vitest";
import { matches, search } from "./search";

describe("search", () => {
  it("matches titles regardless of case", () => {
    expect(matches("Product launch", "LAUNCH")).toBe(true);
  });

  it("ignores surrounding spaces", () => {
    expect(matches("Release notes", "  release  ")).toBe(true);
  });

  it("keeps the source list intact", () => {
    const items = [{ title: "Launch" }, { title: "Design" }];
    expect(search(items, "launch")).toEqual([items[0]]);
    expect(items).toHaveLength(2);
  });
});
`,
  "src/page.tsx": `import { useState } from "react";
import { search } from "./search";

const projects = [
  { title: "Product launch", owner: "Momo" },
  { title: "Search experience", owner: "Pip" },
  { title: "Research notes", owner: "Olive" },
];

export function SearchPage() {
  const [query, setQuery] = useState("");
  return (
    <main>
      <h1>Projects</h1>
      <input value={query} onChange={event => setQuery(event.target.value)} />
      <ul>
        {search(projects, query).map(project => (
          <li key={project.title}>{project.title} · {project.owner}</li>
        ))}
      </ul>
    </main>
  );
}
`,
};
