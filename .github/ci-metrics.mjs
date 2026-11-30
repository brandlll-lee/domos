import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

export async function github(path) {
  const response = await fetch(
    `https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`,
    {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!response.ok)
    throw new Error(`GitHub Actions read failed: ${response.status}`);
  return response.json();
}

export function successfulBase(runs, isAncestor) {
  const run = runs.find(
    (run) => run.conclusion === "success" && isAncestor(run.head_sha),
  );
  if (!run) throw new Error("No verified successful ancestor is available");
  return run.head_sha;
}

export function jobTimings(job) {
  if (!job.started_at || !job.completed_at) return null;
  const seconds = (start, end) =>
    Math.max(0, (Date.parse(end) - Date.parse(start)) / 1000);
  const durations = {
    install: 0,
    build: 0,
    test: 0,
    other: 0,
    total: seconds(job.started_at, job.completed_at),
  };
  for (const step of job.steps ?? []) {
    if (!step.started_at || !step.completed_at) continue;
    const category = /Install dependencies|pnpm install/.test(step.name)
      ? "install"
      : /Build|build-push/.test(step.name)
        ? "build"
        : /Verify|Test|test/.test(step.name)
          ? "test"
          : "other";
    if (category !== "other")
      durations[category] += seconds(step.started_at, step.completed_at);
  }
  durations.other = Math.max(
    0,
    durations.total - durations.install - durations.build - durations.test,
  );
  return durations;
}

export async function reportTimings(keys) {
  const run = await github(`actions/runs/${process.env.GITHUB_RUN_ID}`);
  const jobs = [];
  for (let page = 1; ; page++) {
    const result = await github(
      `actions/runs/${process.env.GITHUB_RUN_ID}/jobs?filter=latest&per_page=100&page=${page}`,
    );
    jobs.push(...result.jobs);
    if (jobs.length >= result.total_count) break;
  }
  const completed = jobs.filter(
    (job) => job.conclusion && job.conclusion !== "skipped" && jobTimings(job),
  );
  const first = Math.min(...completed.map((job) => Date.parse(job.started_at)));
  const text = [
    "\n## Measured CI time\n",
    `Initial queue: ${Math.max(0, (first - Date.parse(run.created_at)) / 1000)} s. Per-job waiting below includes upstream dependencies.`,
    "| Job | Wait incl. dependencies (s) | Install (s) | Build (s) | Verify (s) | Other (s) | Total (s) |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...completed.map((job) => {
      const time = jobTimings(job);
      return `| ${job.name} | ${(Date.parse(job.started_at) - Date.parse(run.created_at)) / 1000} | ${time.install} | ${time.build} | ${time.test} | ${time.other} | ${time.total} |`;
    }),
  ].join("\n");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  console.log(text);
  let history;
  try {
    history = JSON.parse(readFileSync("test-results/ci-timings.json", "utf8"));
  } catch {
    history = {};
  }
  for (const name of Object.keys(keys)) {
    const matching = completed.filter((job) =>
      name === "computer-input"
        ? job.name.startsWith("computer-input /")
        : job.name === name || job.name.startsWith(`${name} (`),
    );
    if (
      !matching.length ||
      matching.some((job) => job.conclusion !== "success")
    )
      continue;
    history[keys[name]] = {
      seconds: Math.max(...matching.map((job) => jobTimings(job).total)),
      at: Date.now(),
    };
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync(
    "test-results/ci-timings.json",
    JSON.stringify(
      Object.fromEntries(
        Object.entries(history)
          .sort((a, b) => b[1].at - a[1].at)
          .slice(0, 50),
      ),
    ),
  );
}
