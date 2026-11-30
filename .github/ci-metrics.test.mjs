import assert from "node:assert/strict";
import { test } from "node:test";
import { jobTimings, successfulBase } from "./ci-metrics.mjs";

test("the successful ancestor retains changes after failed and divergent runs", () => {
  const runs = [
    { head_sha: "failed", conclusion: "failure" },
    { head_sha: "branch", conclusion: "success" },
    { head_sha: "green", conclusion: "success" },
  ];
  assert.equal(
    successfulBase(runs, (sha) => sha !== "branch"),
    "green",
  );
  assert.throws(() => successfulBase(runs, () => false), /successful ancestor/);
});

test("timings separate dependency installation, builds, tests and other work", () => {
  const start = "2026-12-01T00:00:00Z";
  const end = "2026-12-01T00:00:30Z";
  const step = (name, seconds, offset = 0) => ({
    name,
    started_at: new Date(Date.parse(start) + offset * 1000).toISOString(),
    completed_at: new Date(
      Date.parse(start) + (offset + seconds) * 1000,
    ).toISOString(),
  });
  assert.deepEqual(
    jobTimings({
      started_at: start,
      completed_at: end,
      steps: [
        step("Install dependencies", 5),
        step("Build Web", 10, 5),
        step("Verify web workflows", 8, 15),
      ],
    }),
    { install: 5, build: 10, test: 8, other: 7, total: 30 },
  );
  assert.equal(
    jobTimings({ started_at: start, completed_at: null, steps: [] }),
    null,
  );
});
