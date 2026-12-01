import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const platforms = ["ubuntu-latest", "windows-latest", "macos-latest"];
const flags = [
  "code",
  "site",
  "web",
  "desktop",
  "native",
  "input",
  "package",
  "sandbox",
];

export function scope(paths, fullReason, dependencies) {
  if (!fullReason && dependencies) {
    const selected = scope(
      paths.filter(
        (path) =>
          path !== "pnpm-lock.yaml" && !/(^|\/)package\.json$/.test(path),
      ),
    );
    for (const { owner, install, manifest } of dependencies) {
      const extra =
        owner === "."
          ? {
              code: true,
              site: true,
              web: true,
              desktop: true,
              native: true,
              input: true,
              sandbox: true,
            }
          : scope([`${owner}/src/dependencies.ts`]);
      for (const flag of flags) selected[flag] ||= extra[flag] === true;
      if (extra.native) selected.native_os = platforms;
      if (owner === "apps/desktop" && (install || manifest))
        selected.package = true;
      if (
        install &&
        /^(packages\/(agent|hosting)|apps\/(api|cli|controller))$/.test(owner)
      ) {
        selected.desktop =
          selected.package =
          selected.native =
          selected.sandbox =
            true;
        selected.native_os = platforms;
      }
    }
    if (dependencies.length) {
      for (const key of [
        "ci",
        "viewer",
        "work",
        "connections",
        "activity",
        "onboarding",
        "evals",
      ])
        selected[key] = false;
      selected.reason += `; Dependency consumers: ${dependencies.map(({ owner }) => owner).join(", ")}`;
    }
    return selected;
  }
  const desktopTests = paths.flatMap((path) => {
    const test = /^apps\/desktop\/test\/([^/]+)\.spec\.ts$/.exec(path)?.[1];
    if (test) return test === "computer-input" ? [] : [test];
    return path.startsWith("apps/web/src/features/files/") ||
      path === "packages/ui/src/web/attachment.tsx"
      ? ["files"]
      : [];
  });
  const desktopSelection = desktopTests.length
    ? {
        desktop: true,
        desktop_tests: [...new Set(desktopTests)],
        ...(desktopTests.includes("identity") ? { package: true } : {}),
      }
    : {};
  let full = Boolean(fullReason);
  const reasons = fullReason ? [fullReason] : [];
  const nativePlatforms = paths.some((path) =>
    /^(apps\/(desktop|cli)\/|packages\/hosting\/|packages\/agent\/(src\/(harness\/|computer[/.])|test\/harness-(install|process)\.test\.ts$))/.test(
      path,
    ),
  )
    ? platforms
    : platforms.slice(0, 1);
  const select = (extra, reason) => ({
    code: true,
    site: paths.some((path) =>
      /^(apps\/(site\/|web\/src\/)|packages\/ui\/)/.test(path),
    ),
    web: false,
    desktop: false,
    native: false,
    native_os: nativePlatforms,
    input: false,
    package: false,
    sandbox: false,
    full: false,
    evals: false,
    onboarding: false,
    ...extra,
    ...desktopSelection,
    reason,
  });
  const ciPath = (path) =>
    path !== ".github/ci-web.mjs" &&
    /^\.(githooks\/pre-push|github\/(ci(?:-[\w-]+)?\.(test\.)?mjs|release(?:\.test)?\.mjs|verify\.test\.mjs|workflows\/(checks|computer-input|release)\.yml))$/.test(
      path,
    );
  if (
    !full &&
    paths.some(ciPath) &&
    paths.every(
      (path) =>
        ciPath(path) || /^(AGENTS\.md|README.*\.md|docs\/.*\.md)$/.test(path),
    )
  )
    return select({ ci: true }, "CI execution contracts changed");
  const viewerPath = (path) =>
    /^packages\/agent\/src\/harness\/(browser-view|desktop-view)\.mjs$/.test(
      path,
    ) ||
    /^packages\/agent\/test\/(browser-view|desktop-view)\.test\.ts$/.test(
      path,
    ) ||
    path === "apps/web/src/features/computer/viewport.tsx" ||
    path === "apps/web/test/browser-takeover.spec.ts" ||
    path === "apps/desktop/test/computer-input.spec.ts";
  if (
    !full &&
    paths.some(viewerPath) &&
    paths.every(
      (path) =>
        viewerPath(path) ||
        /^(AGENTS\.md|docs\/.*\.md|\.github\/(ci\.(test\.)?mjs|verify\.test\.mjs))$/.test(
          path,
        ),
    )
  )
    return select(
      { web: true, native: true, input: true, viewer: true },
      "Viewer input changed",
    );
  const workPath = (path) =>
    /^apps\/web\/src\/features\/chat\/(work[^/]*\.(tsx|ts|css)|use-chat\.ts)$/.test(
      path,
    ) ||
    /^apps\/web\/src\/features\/(shell\/(environment-switcher|computer-connections)\.(tsx|css)|hosting\/desktop\.ts)$/.test(
      path,
    ) ||
    /^apps\/web\/test\/(work-state\.test\.ts|(bot-work|teams)\.spec\.ts)$/.test(
      path,
    ) ||
    /^apps\/desktop\/(src\/main\.ts|test\/(entry\.mjs|(desktop|workspaces)\.spec\.ts))$/.test(
      path,
    );
  if (
    !full &&
    paths.some(
      (path) =>
        (workPath(path) && path.startsWith("apps/web/src/")) ||
        path === "apps/desktop/test/workspaces.spec.ts" ||
        path === "apps/desktop/test/entry.mjs",
    ) &&
    paths.every(
      (path) =>
        workPath(path) ||
        /^(docs\/.*\.md|\.github\/(ci\.(test\.)?mjs|workflows\/checks\.yml))$/.test(
          path,
        ),
    )
  )
    return select(
      { web: true, desktop: true, work: true },
      "Work or computer management changed",
    );
  const connectionPath = (path) =>
    /^apps\/web\/src\/features\/apps\/(center|connection-(detail|details|editor|login|page|setup))\.(tsx|css)$/.test(
      path,
    ) ||
    path === "apps/web/src/features/apps/style.css" ||
    path === "apps/web/src/features/chat/page.tsx" ||
    path === "apps/web/test/app-connections.spec.ts" ||
    path === "apps/web/test/drafts.spec.ts" ||
    path === "packages/agent/src/mcp/catalog.ts";
  if (
    !full &&
    paths.some(connectionPath) &&
    paths.every(
      (path) =>
        connectionPath(path) ||
        /^(AGENTS\.md|docs\/.*\.md|\.github\/(ci\.(test\.)?mjs|workflows\/checks\.yml))$/.test(
          path,
        ),
    )
  )
    return select(
      { web: true, connections: true },
      "Application connections changed",
    );
  const activityPath = (path) =>
    path === "apps/web/src/main.tsx" ||
    path === "apps/desktop/test/desktop.spec.ts" ||
    /^apps\/web\/src\/features\/chat\/(activity-state\.ts|working-presence\.(tsx|css)|typing-dots\.tsx|messages\.tsx|page\.tsx|use-chat\.ts|style\.css|copy\.ts)$/.test(
      path,
    ) ||
    /^apps\/web\/test\/((work|chat|transcript)-state\.test\.ts|(bot-work|chat-history|chat-identity|conversations|drafts|files|interactions|message-appearance|messaging|teams)\.spec\.ts)$/.test(
      path,
    );
  if (
    !full &&
    paths.some(
      (path) =>
        (path.startsWith("apps/web/src/features/chat/") ||
          path.startsWith("apps/web/test/")) &&
        activityPath(path),
    ) &&
    paths.every(
      (path) =>
        activityPath(path) ||
        /^(AGENTS\.md|docs\/.*\.md|\.github\/(ci\.(test\.)?mjs|workflows\/checks\.yml))$/.test(
          path,
        ),
    )
  )
    return select({ web: true, activity: true }, "Chat activity changed");
  const onboarding =
    !full &&
    paths.some((path) =>
      /^(packages\/ui\/src\/web\/startup|apps\/(desktop\/src\/setup|desktop\/test\/(desktop|runtime|avatars|workspaces)\.spec\.ts$|web\/src\/features\/onboarding))/.test(
        path,
      ),
    ) &&
    paths.every(
      (path) =>
        /^(docs\/.*\.md|AGENTS\.md|pnpm-lock\.yaml|packages\/ui\/package\.json|\.github\/(ci\.(test\.)?mjs|workflows\/checks\.yml))$/.test(
          path,
        ) ||
        /^packages\/ui\/(src\/(assets\.d\.ts|tokens\.ts)|assets\/startup-[^/]+\.png|src\/web\/(startup[^/]*\.(tsx|ts|css)|startup\/[^/]+\.(tsx|css)|(avatar|theme)\.tsx|engine-mark\.(tsx|css)|engine-assets\/[^/]+\.svg))$/.test(
          path,
        ) ||
        /^apps\/desktop\/(src\/setup\.(tsx|css|html)|build\.mjs|test\/(desktop|runtime|avatars|files|identity|notifications|workspaces)\.spec\.ts)$/.test(
          path,
        ) ||
        /^apps\/web\/test\/(onboarding|models|computer-settings)\.spec\.ts$/.test(
          path,
        ) ||
        /^apps\/web\/src\/features\/(onboarding\/root|hosting\/root|shell\/titlebar|computer\/permission|models\/(model-setting|setup-models)|bots\/(details\/model|engine-mark)|apps\/connection-details|chat\/(context|conversations|header|work-detail)|settings\/ai|usage\/(charts|page|quota|tables))\.(tsx|css)$/.test(
          path,
        ) ||
        /^apps\/web\/src\/features\/bots\/assets\/(codex|claude-code|antigravity|grok|devin|cursor)\.svg$/.test(
          path,
        ),
    );
  if (onboarding)
    return select(
      { web: true, desktop: true, onboarding: true },
      "Startup or onboarding changed",
    );
  const evalPath = (path) =>
    /^(packages\/agent\/(src\/evals\/|test\/(.*eval.*|memory-trace)\.test\.ts$)|apps\/cli\/(src\/eval-[^/]+\.ts$|test\/evals\.test\.ts$))/.test(
      path,
    );
  const evals =
    !full &&
    paths.some(evalPath) &&
    paths.every(
      (path) =>
        evalPath(path) ||
        /^(AGENTS\.md|\.gitignore|docs\/.*\.md|\.github\/(ci\.(test\.)?mjs|workflows\/checks\.yml))$/.test(
          path,
        ),
    );
  if (evals) return select({ evals: true }, "Evaluation contracts changed");
  const selected = Object.fromEntries(flags.map((flag) => [flag, full]));
  for (const path of paths) {
    if (
      ciPath(path) ||
      /^(\.gitignore|AGENTS\.md|README[^/]*\.md|docs\/.*\.md)$/.test(path)
    )
      continue;
    selected.code = true;
    if (path.startsWith("apps/site/")) {
      selected.site = true;
      continue;
    }
    if (path === ".github/sandbox.sh") {
      selected.sandbox = true;
      continue;
    }
    if (path === ".github/desktop-startup.test.mjs") {
      selected.desktop = true;
      continue;
    }
    if (path === ".github/ci-web.mjs") {
      selected.web = selected.desktop = true;
      continue;
    }
    if (path === "playwright.config.ts") {
      selected.web = true;
      continue;
    }
    if (
      /(^|\/)package\.json$/.test(path) ||
      /^(\.github\/|pnpm-|\.node-version$|tsconfig|biome|vitest|playwright)/.test(
        path,
      )
    ) {
      for (const flag of flags) selected[flag] = true;
      full = true;
      reasons.push(`Shared configuration or dependency: ${path}`);
      continue;
    }
    if (/^(apps\/web\/|packages\/ui\/)/.test(path)) {
      selected.web = true;
      selected.site ||= /^(apps\/web\/src\/|packages\/ui\/)/.test(path);
      if (
        /\/computer\/|\/viewer-input|\/browser-takeover|\/computer-settings/.test(
          path,
        )
      )
        selected.native = selected.input = true;
      if (path.startsWith("packages/ui/assets/"))
        selected.desktop = selected.package = true;
      continue;
    }
    if (path.startsWith("apps/desktop/")) {
      selected.desktop = true;
      if (/^apps\/desktop\/src\/.*\.(css|html|tsx)$/.test(path)) continue;
      selected.native = true;
      if (path === "apps/desktop/build.mjs") selected.package = true;
      if (/\/computer|\/input|\/preload|\/src\/main/.test(path))
        selected.input = true;
      continue;
    }
    if (
      /^(apps\/(api|cli|controller)\/|packages\/(agent|hosting)\/|deploy\/)/.test(
        path,
      )
    ) {
      if (
        /\/harness\/|\/runtime\/|\/computer[/.]|packages\/hosting\/|apps\/(cli|controller)\/|apps\/api\/(src|test)\/(startup|onboarding|computer-services)|deploy\/|\/(files|work-environment|container|sandbox|remote-files)\./.test(
          path,
        )
      )
        selected.native = true;
      if (
        /packages\/hosting\/|apps\/controller\/|apps\/api\/src\/hosting\/|deploy\/|\/(files|work-environment|container|stack-container|sandbox|remote-files)\./.test(
          path,
        )
      )
        selected.sandbox = true;
      if (
        /\/computer[/.]|\/(browser|desktop|computer|cursor)[^/]*\./.test(path)
      )
        selected.web = selected.input = true;
      continue;
    }
    for (const flag of flags) selected[flag] = true;
    full = true;
    reasons.push(`Unmapped path: ${path}`);
  }
  selected.native ||= selected.input;
  return {
    ...selected,
    ...desktopSelection,
    native_os: full ? platforms : nativePlatforms,
    full,
    evals: false,
    onboarding: false,
    reason:
      reasons.join("; ") ||
      (selected.code ? "Affected source contracts" : "Documentation only"),
  };
}

export function changedPaths(base, head, cwd) {
  return execFileSync(
    "git",
    ["diff", "--name-only", "--no-renames", "-z", base, head],
    {
      cwd,
      encoding: "utf8",
    },
  )
    .split("\0")
    .filter(Boolean);
}

export async function scopeForChanges(paths, base, head, cwd, fullReason) {
  if (
    !fullReason &&
    paths.some(
      (path) => path === "pnpm-lock.yaml" || /(^|\/)package\.json$/.test(path),
    )
  ) {
    try {
      const { readDependencyChanges } = await import("./ci-dependencies.mjs");
      return scope(
        paths,
        undefined,
        await readDependencyChanges(base, head, cwd),
      );
    } catch (error) {
      console.error(`Dependency impact unavailable: ${error.message}`);
    }
  }
  return scope(paths, fullReason);
}

export const suites = {
  evals: [
    "packages/agent/test/task-evals.test.ts",
    "packages/agent/test/memory-eval.test.ts",
    "packages/agent/test/memory-trace.test.ts",
    "packages/agent/test/computer-evals.test.ts",
    "packages/agent/test/trajectory-evals.test.ts",
    "apps/cli/test/evals.test.ts",
  ],
  native: [
    "packages/agent/test/harness-process.test.ts",
    "packages/agent/test/harness-protocols.test.ts",
    "packages/agent/test/harness-context.test.ts",
    "packages/agent/test/harness-recovery.test.ts",
    "packages/agent/test/harness-install.test.ts",
    "packages/agent/test/computer.test.ts",
    "packages/agent/test/remote-files.test.ts",
    "packages/hosting/test/install.test.ts",
    "apps/desktop/test/host.test.ts",
    "apps/api/test/startup.test.ts",
    "apps/api/test/onboarding.test.ts",
    "apps/api/test/computer-services.test.ts",
  ],
  browser: ["packages/agent/test/computer-services.test.ts"],
};

export function assertNode(version = process.versions.node) {
  const major = readFileSync(
    new URL("../.node-version", import.meta.url),
    "utf8",
  ).trim();
  if (version.split(".")[0] !== major)
    throw new Error(`Use Node ${major} for pnpm verify; received ${version}.`);
}

export function plan(
  selected,
  { shard, platform = process.platform, transport = "docker" } = {},
) {
  const pnpm = (...args) => ["pnpm", ...args];
  const vitest = (...files) =>
    pnpm(
      "exec",
      "vitest",
      "run",
      ...files,
      "--reporter=default",
      "--reporter=junit",
      "--outputFile.junit=test-results/unit.xml",
    );
  const playwright = (...args) =>
    platform === "linux"
      ? ["xvfb-run", "-a", "pnpm", "exec", "playwright", "test", ...args]
      : pnpm("exec", "playwright", "test", ...args);
  const jobs = {
    check: [
      [
        "node",
        "--test",
        ".github/ci.test.mjs",
        ".github/verify.test.mjs",
        ".github/ci-dependencies.test.mjs",
        ".github/ci-web.test.mjs",
        ".github/ci-metrics.test.mjs",
        ...(selected.code ? [".github/release.test.mjs"] : []),
      ],
    ],
  };
  if (!selected.code) return jobs;
  if (selected.ci) {
    jobs.check.push(pnpm("exec", "biome", "check", ".github"));
    return jobs;
  }
  jobs.check.push(pnpm("lint"), pnpm("typecheck"));
  if (selected.viewer)
    jobs.check.push(
      vitest(
        "packages/agent/test/desktop-view.test.ts",
        "packages/agent/test/browser-view.test.ts",
        "packages/agent/test/computer-input.test.ts",
        "packages/agent/test/computer-control.test.ts",
        "packages/agent/test/browser-runtime.test.ts",
        "apps/web/test/viewer-input.test.ts",
      ),
    );
  else if (selected.work)
    jobs.check.push(
      vitest(
        "apps/web/test/work-state.test.ts",
        "apps/web/test/chat-state.test.ts",
        "apps/web/test/transcript-state.test.ts",
        "apps/web/test/workspace-state.test.ts",
      ),
    );
  else if (selected.activity)
    jobs.check.push(
      vitest(
        "apps/web/test/work-state.test.ts",
        "apps/web/test/chat-state.test.ts",
        "apps/web/test/transcript-state.test.ts",
      ),
    );
  else if (selected.connections)
    jobs.check.push(
      vitest(
        "apps/api/test/mcp.test.ts",
        "apps/web/test/workspace-state.test.ts",
      ),
    );
  else if (selected.onboarding)
    jobs.check.push(
      vitest(
        "apps/api/test/onboarding.test.ts",
        "apps/api/test/startup.test.ts",
      ),
    );
  else
    jobs.check.push(
      pnpm(
        "test:ci",
        selected.evals ? "evals" : "unit",
        "--reporter=default",
        "--reporter=junit",
        "--outputFile.junit=test-results/unit.xml",
      ),
    );
  if (selected.site) jobs.check.push(pnpm("--filter", "@domos/site", "test"));
  if (selected.evals) return jobs;
  let web = [];
  if (selected.viewer) web = ["browser-takeover", "computer-settings"];
  else if (selected.work)
    web = ["bot-work", "teams", "drafts", "conversations"];
  else if (selected.connections)
    web = ["app-connections", "drafts", "conversations"];
  else if (selected.activity)
    web = [
      "bot-work",
      "chat-history",
      "chat-identity",
      "conversations",
      "drafts",
      "files",
      "interactions",
      "message-appearance",
      "messaging",
      "teams",
    ];
  else if (selected.onboarding)
    web = ["onboarding", "models", "computer-settings"];
  if (selected.web)
    jobs.web = [
      pnpm("build"),
      playwright(
        ...web.map((name) => `apps/web/test/${name}.spec.ts`),
        ...(shard ? [`--shard=${shard}`] : []),
        "--output=test-results/e2e",
      ),
    ];
  const desktop = ["desktop", "runtime", "update-feed"];
  if (selected.package)
    desktop.push("files", "workspaces", "notifications", "avatars");
  else if (selected.onboarding) desktop.push("avatars", "workspaces");
  else if (selected.work) desktop.push("workspaces");
  if (selected.desktop)
    jobs.desktop = [
      pnpm("--filter", "@domos/desktop", "build"),
      ["node", "--test", ".github/desktop-startup.test.mjs"],
      pnpm("exec", "playwright", "install", "chromium", "--only-shell"),
      playwright(
        "--config",
        "apps/desktop/playwright.config.ts",
        ...[...new Set([...desktop, ...(selected.desktop_tests ?? [])])]
          .filter(
            (name) =>
              !(name === "identity" && selected.package) &&
              existsSync(
                new URL(
                  `../apps/desktop/test/${name}.spec.ts`,
                  import.meta.url,
                ),
              ),
          )
          .map((name) => `${name}.spec.ts`),
      ),
    ];
  if (selected.package)
    jobs.desktop.push(
      pnpm(
        "--filter",
        "@domos/desktop",
        "exec",
        "electron-builder",
        "--win",
        "nsis",
        "--publish",
        "never",
        "--config.win.signExecutable=false",
      ),
      ["node", "--test", "apps/desktop/test/package.test.mjs"],
      [
        "node",
        ".github/release.mjs",
        "apps/desktop/release",
        "deploy/release.json",
      ],
      playwright(
        "--config",
        "apps/desktop/playwright.config.ts",
        "identity.spec.ts",
        "--output=test-results/desktop/identity",
      ),
    );
  if (selected.native) {
    jobs.native = selected.viewer
      ? []
      : [
          pnpm(
            "test:ci",
            "native",
            "--reporter=default",
            "--reporter=junit",
            "--outputFile.junit=test-results/harness.xml",
          ),
        ];
    if (selected.input)
      jobs.native.push(
        platform === "linux"
          ? [
              "xvfb-run",
              "-a",
              "pnpm",
              "test:ci",
              "browser",
              "--reporter=default",
              "--reporter=junit",
              "--outputFile.junit=test-results/browser.xml",
            ]
          : pnpm(
              "test:ci",
              "browser",
              "--reporter=default",
              "--reporter=junit",
              "--outputFile.junit=test-results/browser.xml",
            ),
      );
  }
  if (selected.input && platform !== "linux") {
    jobs["computer-input"] = [
      playwright(
        "--config",
        "apps/desktop/playwright.config.ts",
        "computer-input.spec.ts",
      ),
    ];
    jobs["computer-input"].push(
      pnpm("exec", "playwright", "install", "chromium", "--only-shell"),
      pnpm("build"),
      playwright(
        "browser-takeover.spec.ts",
        "--grep=@input",
        "--output=test-results/takeover",
      ),
    );
  }
  if (selected.sandbox)
    jobs.sandbox = [
      ...(transport === "both" ? ["docker", "ssh"] : [transport]).map(
        (value) => ["bash", ".github/sandbox.sh", value],
      ),
    ];
  return jobs;
}

export function measurementKey(selected, job) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        job,
        plan(selected, { platform: "win32" })[job],
        job === "native" ? selected.native_os : undefined,
        job === "check" &&
          Boolean(selected.web || selected.desktop || selected.input),
      ]),
    )
    .digest("hex");
}

export function preview(selected, history) {
  if (!history) {
    try {
      history = JSON.parse(
        readFileSync("test-results/ci-timings.json", "utf8"),
      );
    } catch {
      history = {};
    }
  }
  const focused =
    selected.viewer ||
    selected.ci ||
    selected.work ||
    selected.connections ||
    selected.activity ||
    selected.onboarding;
  const definitions = {
    check: [
      ["ubuntu-latest"],
      5,
      selected.ci
        ? "CI selection, hook and workflow contracts with lint"
        : selected.code
          ? "Selection contracts, lint, types and unit tests"
          : "Selection and hook contracts",
    ],
    web: [
      ["ubuntu-latest", "ubuntu-latest"],
      focused ? 10 : 30,
      "Web workflows in two test-level shards",
    ],
    desktop: [
      ["windows-latest"],
      15,
      "Desktop startup and selected packaging contracts",
    ],
    native: [
      selected.native_os,
      focused ? 10 : 15,
      "Native process and browser contracts on affected operating systems",
    ],
    "computer-input": [
      platforms.slice(1),
      focused ? 6 : 10,
      "Native desktop and platform browser input",
    ],
    sandbox: [["ubuntu-latest"], 25, "Docker and SSH work environments"],
  };
  const jobs = Object.fromEntries(
    Object.keys(plan(selected, { platform: "win32" })).map((name) => {
      const [runners, timeoutMinutes, reason] = definitions[name];
      const seconds = history[measurementKey(selected, name)]?.seconds;
      const estimatedMinutes =
        Number.isFinite(seconds) && seconds > 0
          ? Math.ceil(seconds / 6) / 10
          : null;
      return [name, { runners, estimatedMinutes, timeoutMinutes, reason }];
    }),
  );
  return {
    reason: selected.reason,
    basis:
      "Measured successful runs with the same commands; excludes queue time. Timeouts only bound failures",
    jobs,
    wallMinutes: Object.values(jobs).every(
      (job) => job.estimatedMinutes !== null,
    )
      ? jobs.check.estimatedMinutes +
        Math.max(
          0,
          ...Object.entries(jobs)
            .filter(([name]) => name !== "check")
            .map(([, job]) => job.estimatedMinutes),
        )
      : null,
    runnerMinutes: Object.values(jobs).every(
      (job) => job.estimatedMinutes !== null,
    )
      ? Object.values(jobs).reduce(
          (sum, job) => sum + job.estimatedMinutes * job.runners.length,
          0,
        )
      : null,
  };
}

export function execute(
  commands,
  { cwd = process.cwd(), env = process.env } = {},
) {
  for (const args of commands) {
    console.log(`> ${args.join(" ")}`);
    let [command, ...parameters] = args;
    if (command === "node") command = process.execPath;
    else if (command === "pnpm") {
      if (!process.env.npm_execpath)
        throw new Error("Run checks through pnpm verify.");
      command = process.execPath;
      parameters = [process.env.npm_execpath, ...parameters];
    } else if (command === "xvfb-run") {
      const index = parameters.indexOf("pnpm");
      if (index >= 0) {
        if (!process.env.npm_execpath)
          throw new Error("Run checks through pnpm verify.");
        parameters.splice(index, 1, process.execPath, process.env.npm_execpath);
      }
    }
    const started = performance.now();
    const result = spawnSync(command, parameters, {
      cwd,
      env,
      stdio: "inherit",
    });
    if (env.GITHUB_STEP_SUMMARY && process.env.GITHUB_ACTIONS === "true")
      appendFileSync(
        env.GITHUB_STEP_SUMMARY,
        `\n- \`${args.join(" ")}\`: ${((performance.now() - started) / 1000).toFixed(1)} s; ${result.status === 0 ? "passed" : "failed"}.\n`,
      );
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw new Error(
        `${args[0]} failed: ${result.signal ?? `exit ${result.status}`}`,
      );
  }
}

export function webFingerprints(
  entries,
  commands,
  node = process.versions.node,
) {
  const testFile = /^apps\/web\/test\/[^/]+\.spec\.ts$/;
  const independent = /^apps\/web\/test\/[^/]+\.spec\.ts(?:-snapshots\/|$)/;
  const digest = (value) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
  const common = digest([
    node,
    process.platform,
    process.arch,
    commands,
    execute.toString(),
    entries.filter(
      ([path]) =>
        !independent.test(path) &&
        !/^\.github\/|^docs\/|^AGENTS\.md$/.test(path),
    ),
  ]);
  const selected = commands.at(-1).filter((value) => testFile.test(value));
  for (const path of selected)
    if (!entries.some(([file]) => file === path))
      throw new Error(`Required web test is missing: ${path}`);
  return Object.fromEntries(
    entries
      .filter(
        ([path]) =>
          testFile.test(path) && (!selected.length || selected.includes(path)),
      )
      .map(([path, hash]) => [
        path,
        digest([
          common,
          hash,
          entries.filter(([asset]) => asset.startsWith(`${path}-snapshots/`)),
        ]),
      ]),
  );
}

export function verifiedWebFiles(report, files) {
  const result = {};
  for (const match of report.matchAll(/<testsuite\s+([^>]+)>/g)) {
    const attributes = Object.fromEntries(
      [...match[1].matchAll(/(\w+)="([^"]*)"/g)].map((value) => [
        value[1],
        value[2],
      ]),
    );
    const file = files.find(
      (path) =>
        path === attributes.name || path.endsWith(`/${attributes.name}`),
    );
    if (
      file &&
      Number(attributes.tests) > 0 &&
      ["failures", "errors", "skipped"].every((key) => attributes[key] === "0")
    )
      result[file] = Number(attributes.tests);
  }
  return result;
}

export function verifyWeb(commands, { cwd, evidence }) {
  const saved = existsSync(evidence.path)
    ? JSON.parse(readFileSync(evidence.path, "utf8"))
    : {};
  const files = Object.keys(evidence.fingerprints);
  if (!files.length) throw new Error("Web verification has no test files.");
  const pending = files.filter(
    (file) =>
      saved[file]?.fingerprint !== evidence.fingerprints[file] ||
      !Number.isInteger(saved[file]?.tests) ||
      saved[file].tests <= 0,
  );
  console.log(
    `Web evidence: ${files.length - pending.length} files reused; ${pending.length} files to run.`,
  );
  if (!pending.length) return;
  const report = join(cwd, "test-results/web.xml");
  rmSync(report, { force: true });
  const run = commands.map((args) => [...args]);
  const tests = run
    .at(-1)
    .filter((value) => !/^apps\/web\/test\/[^/]+\.spec\.ts$/.test(value));
  tests.splice(tests.indexOf("test") + 1, 0, ...pending);
  run[run.length - 1] = tests;
  let completed = {};
  let failed = false;
  try {
    execute(run, { cwd });
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (existsSync(report)) {
      completed = verifiedWebFiles(readFileSync(report, "utf8"), pending);
      if (failed && Object.keys(completed).length === pending.length)
        completed = {};
      for (const [file, count] of Object.entries(completed))
        saved[file] = {
          fingerprint: evidence.fingerprints[file],
          tests: count,
          tree: evidence.tree,
          completedAt: new Date().toISOString(),
        };
      mkdirSync(resolve(evidence.path, ".."), { recursive: true });
      writeFileSync(`${evidence.path}.tmp`, JSON.stringify(saved, null, 2));
      renameSync(`${evidence.path}.tmp`, evidence.path);
    }
  }
  const missing = pending.filter((file) => !completed[file]);
  if (missing.length)
    throw new Error(
      `Web verification lacks passing evidence: ${missing.join(", ")}`,
    );
}

export async function snapshot(root, tree, use) {
  const directory = mkdtempSync(join(tmpdir(), "domos-verify-"));
  const target = join(directory, "source");
  mkdirSync(target);
  try {
    execFileSync(
      "git",
      [
        "archive",
        "--format=tar",
        `--output=${join(directory, "source.tar")}`,
        tree,
      ],
      { cwd: root },
    );
    execFileSync("tar", ["-xf", "source.tar", "-C", "source"], {
      cwd: directory,
    });
    return await use(target);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function selection() {
  if (process.env.VERIFY_SELECTION) {
    const selected = JSON.parse(process.env.VERIFY_SELECTION);
    if (process.env.VERIFY_REFINE === "true")
      selected.scope = await scopeForChanges(
        selected.paths,
        selected.base,
        selected.head,
        undefined,
        selected.fullReason,
      );
    return selected;
  }
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  let fullReason =
    process.env.GITHUB_EVENT_NAME === "workflow_dispatch"
      ? "Manual full validation"
      : process.env.GITHUB_REF.startsWith("refs/tags/")
        ? "Version tag requires full validation"
        : undefined;
  let base = event.pull_request?.base.sha ?? event.before;
  const head = process.env.GITHUB_SHA;
  try {
    if (
      !fullReason &&
      process.env.GITHUB_ACTIONS === "true" &&
      process.env.GITHUB_EVENT_NAME === "push"
    ) {
      const { github, successfulBase } = await import("./ci-metrics.mjs");
      const branch = process.env.GITHUB_REF.slice("refs/heads/".length);
      const runs = await github(
        `actions/workflows/checks.yml/runs?event=push&status=success&branch=${encodeURIComponent(branch)}&per_page=100`,
      );
      base = successfulBase(
        runs.workflow_runs,
        (sha) =>
          spawnSync("git", ["merge-base", "--is-ancestor", sha, head])
            .status === 0,
      );
    }
    const paths = fullReason ? [] : changedPaths(base, head);
    return {
      base,
      head,
      paths,
      fullReason,
      scope:
        process.env.VERIFY_DISCOVERY === "true"
          ? scope(paths, fullReason)
          : await scopeForChanges(paths, base, head, undefined, fullReason),
    };
  } catch (error) {
    console.error(
      `Changed paths unavailable; selecting full validation: ${error.message}`,
    );
    fullReason = "Git comparison unavailable";
    return {
      base,
      head,
      paths: [],
      fullReason,
      scope: scope([], fullReason),
    };
  }
}

export function schedule(selected, jobs, platform = process.platform) {
  const ci = Object.keys(jobs).filter(
    (name) =>
      (name === "sandbox" && platform !== "linux") ||
      (name === "desktop" && selected.package && platform !== "win32"),
  );
  return { local: Object.keys(jobs).filter((name) => !ci.includes(name)), ci };
}

export function verify(selected, options = {}) {
  const jobs = plan(selected, options);
  const assigned = schedule(selected, jobs);
  const job = options.job ?? "check";
  console.log(
    JSON.stringify(
      { scope: selected, forecast: preview(selected), jobs, ...assigned },
      null,
      2,
    ),
  );
  if (!Object.hasOwn(jobs, job))
    throw new Error(`Required check ${job} is absent from this plan.`);
  if (assigned.ci.includes(job))
    throw new Error(`Check ${job} requires its CI operating system.`);
  if (job === "web" && options.evidence) verifyWeb(jobs[job], options);
  else
    execute(jobs[job], {
      ...options,
      env: {
        ...(options.env ?? process.env),
        ...(job === "sandbox" ? { DOMOS_CONTAINER_TESTS: "1" } : {}),
      },
    });
}

async function verifyTree(root, base, tree, fullReason, job = "check") {
  const paths = fullReason ? [] : changedPaths(base, tree, root);
  if (!fullReason && !paths.length) {
    console.log("No changes to verify.");
    return;
  }
  await snapshot(root, tree, async (cwd) => {
    const source = await import(
      pathToFileURL(join(cwd, ".github/ci.mjs")).href
    );
    source.assertNode();
    const dependencyInputs =
      !fullReason &&
      paths.some(
        (path) =>
          path === "pnpm-lock.yaml" || /(^|\/)package\.json$/.test(path),
      );
    if (dependencyInputs)
      execute([["pnpm", "install", "--frozen-lockfile"]], { cwd });
    const selected = await source.scopeForChanges(
      paths,
      base,
      tree,
      root,
      fullReason,
    );
    console.log(
      JSON.stringify(
        { base, tree, paths, forecast: source.preview(selected) },
        null,
        2,
      ),
    );
    const jobs = source.plan(selected);
    const directory = resolve(
      root,
      execFileSync("git", ["rev-parse", "--git-path", "domos-verify"], {
        cwd: root,
        encoding: "utf8",
      }).trim(),
    );
    const fingerprint = createHash("sha256")
      .update(
        JSON.stringify([
          execFileSync("git", ["rev-parse", `${tree}^{tree}`], {
            cwd: root,
            encoding: "utf8",
          }).trim(),
          jobs.check,
          process.versions.node,
          process.platform,
          process.arch,
          Object.entries(process.env)
            .filter(([name]) =>
              /^(CI$|DOMOS_|CUA_|AGENT_BROWSER_|NODE_|VITEST_)/.test(name),
            )
            .sort(),
        ]),
      )
      .digest("hex");
    const checkPath = join(directory, "check.sha256");
    const reused =
      job === "check" &&
      existsSync(checkPath) &&
      readFileSync(checkPath, "utf8") === fingerprint;
    const web = job === "web" ? jobs.web : undefined;
    const entries = web
      ? execFileSync("git", ["ls-tree", "-rz", tree], {
          cwd: root,
          encoding: "utf8",
        })
          .split("\0")
          .filter(Boolean)
          .map((entry) => {
            const [metadata, path] = entry.split("\t");
            return [path, metadata.split(" ").at(-1)];
          })
      : [];
    const evidence = web
      ? {
          tree,
          path: join(directory, "web.json"),
          fingerprints: source.webFingerprints(entries, web),
        }
      : undefined;
    if (reused) console.log(`Reused passed check for tree ${tree}.`);
    else {
      if (selected.code && !dependencyInputs)
        execute([["pnpm", "install", "--frozen-lockfile"]], { cwd });
      source.verify(selected, { cwd, evidence, job });
      if (job === "check") {
        mkdirSync(directory, { recursive: true });
        writeFileSync(`${checkPath}.tmp`, fingerprint);
        renameSync(`${checkPath}.tmp`, checkPath);
      }
    }
    console.log(
      `Verified ${job}. Pending CI: ${
        Object.keys(jobs)
          .filter((name) => name !== job)
          .join(", ") || "none"
      }.`,
    );
  });
}

export function report(results) {
  const scope = results.check.outputs;
  const expected = {
    check: true,
    native: scope.native === "true",
    web: scope.web === "true",
    "computer-input": scope.input === "true",
    desktop: scope.desktop === "true",
    sandbox: scope.sandbox === "true",
  };
  const rows = ["| Check | Result |", "| --- | --- |"];
  let failed = false;
  for (const [name, required] of Object.entries(expected)) {
    const result = results[name].result;
    if (required ? result !== "success" : result !== "skipped") failed = true;
    rows.push(
      `| ${name} | ${required || result !== "skipped" ? result : "Omitted by change scope"} |`,
    );
  }
  return { failed, text: `${rows.join("\n")}\n` };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    assertNode();
    const args = process.argv.slice(2);
    const command = args[0];
    if (command === "hooks") {
      if (existsSync(".git")) {
        chmodSync(".githooks/pre-push", 0o755);
        execFileSync("git", [
          "config",
          "--local",
          "core.hooksPath",
          ".githooks",
        ]);
      }
    } else if (command === "result") {
      const result = report(JSON.parse(process.env.RESULTS));
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, result.text);
      try {
        const { reportTimings } = await import("./ci-metrics.mjs");
        const results = JSON.parse(process.env.RESULTS);
        const selected = JSON.parse(
          results.check.outputs.selection ?? "null",
        )?.scope;
        await reportTimings(
          selected
            ? Object.fromEntries(
                Object.keys(plan(selected, { platform: "win32" })).map(
                  (name) => [name, measurementKey(selected, name)],
                ),
              )
            : {},
        );
      } catch (error) {
        appendFileSync(
          process.env.GITHUB_STEP_SUMMARY,
          `\nTiming data unavailable: ${error.message}\n`,
        );
      }
      if (result.failed) process.exitCode = 1;
    } else if (command === "test") {
      const suite = args[1];
      if (suite !== "unit" && !Object.hasOwn(suites, suite))
        throw new Error(`Unknown test suite: ${suite}`);
      const files =
        suite === "unit"
          ? Object.entries(suites)
              .filter(([name]) => name !== "evals")
              .flatMap(([, files]) => files)
              .map((path) => `--exclude=${path}`)
          : suites[suite];
      execute([["pnpm", "exec", "vitest", "run", ...files, ...args.slice(2)]]);
    } else if (command === "verify") {
      const jobIndex = args.indexOf("--job");
      if (jobIndex >= 0 && !args[jobIndex + 1])
        throw new Error("--job requires a check name.");
      if (
        process.env.GITHUB_ACTIONS === "true" ||
        process.env.VERIFY_SELECTION
      ) {
        const selected = await selection();
        verify(selected.scope, {
          job: jobIndex >= 0 ? args[jobIndex + 1] : undefined,
          shard: process.env.VERIFY_SHARD,
          transport: process.env.VERIFY_TRANSPORT,
        });
      } else if (args.includes("--push")) {
        const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
          encoding: "utf8",
        }).trim();
        for (const line of readFileSync(0, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)) {
          const [ref, local, , remote] = line.trim().split(/\s+/);
          if (/^0+$/.test(local)) continue;
          const base = /^0+$/.test(remote)
            ? execFileSync("git", ["hash-object", "-t", "tree", "--stdin"], {
                input: "",
                encoding: "utf8",
              }).trim()
            : remote;
          await verifyTree(
            root,
            base,
            local,
            ref.startsWith("refs/tags/")
              ? "Version tag requires full validation"
              : undefined,
            "check",
          );
        }
      } else {
        const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
          encoding: "utf8",
        }).trim();
        const base = execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim();
        const tree = execFileSync("git", ["write-tree"], {
          encoding: "utf8",
        }).trim();
        if (args.includes("--plan")) {
          const paths = changedPaths(base, tree, root);
          const selected = await scopeForChanges(paths, base, tree, root);
          console.log(
            JSON.stringify(
              {
                base,
                tree,
                paths,
                scope: selected,
                forecast: preview(selected),
                jobs: plan(selected),
              },
              null,
              2,
            ),
          );
        } else
          await verifyTree(
            root,
            base,
            tree,
            undefined,
            jobIndex >= 0 ? args[jobIndex + 1] : undefined,
          );
      }
    } else {
      const selected = await selection();
      selected.forecast = preview(selected.scope);
      appendFileSync(
        process.env.GITHUB_OUTPUT,
        `${Object.entries(selected.scope)
          .map(([key, value]) => `${key}=${JSON.stringify(value)}\n`)
          .join(
            "",
          )}forecast=${JSON.stringify(selected.forecast)}\nselection=${JSON.stringify(selected)}\n`,
      );
      if (process.env.GITHUB_STEP_SUMMARY)
        appendFileSync(
          process.env.GITHUB_STEP_SUMMARY,
          [
            `## Validation plan\n\n${selected.scope.full ? "Full" : "Selected"} validation: ${selected.forecast.reason}\n`,
            "| Job | Runners | Estimate per runner (min) | Timeout (min) | Reason |",
            "| --- | --- | --- | --- | --- |",
            ...Object.entries(selected.forecast.jobs).map(
              ([name, job]) =>
                `| ${name} | ${job.runners.join(", ")} | ${job.estimatedMinutes ?? "Unknown"} | ${job.timeoutMinutes} | ${job.reason} |`,
            ),
            `\nEstimated execution: ${selected.forecast.wallMinutes ?? "Unknown"} min. Estimated runner work: ${selected.forecast.runnerMinutes ?? "Unknown"} min. Estimates use successful matching commands and exclude queue time. Timeouts are failure guards.\n`,
          ].join("\n"),
        );
      console.log(
        JSON.stringify({ ...selected, jobs: plan(selected.scope) }, null, 2),
      );
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
