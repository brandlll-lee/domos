# Verification

Use Node 24, as specified by `.node-version`. Run `pnpm install` to install dependencies and the repository Git hook.

## Before a commit

Stage the intended files, then run:

```sh
pnpm verify --plan
pnpm verify
```

The plan compares the index with `HEAD`. Verification exports that index to a temporary directory and runs its `check` job. Unstaged files do not enter the check. Temporary source and dependencies are removed when the command finishes or fails. Use `pnpm verify --job <name>` for a selected deeper check. The default command reports other selected jobs as pending CI.

The plan lists selected jobs, runners, selection reasons, estimated minutes and job timeouts. It names the path or event that selects full validation. Estimates use planning baselines. They exclude runner queues and do not guarantee completion time. Runner minutes add all matrix entries; wall minutes follow the longest parallel job after `check`. The Actions summary shows the same forecast.

Local verification retains passing web-file evidence in the Git directory. It reuses a result only when the product and shared test inputs, dependencies, commands, Node version, platform, test file and its snapshots match. A failed run retains evidence for its passing files. Changed, failed or missing files run again. Zero tests, skipped tests, missing reports and abnormal process exits cannot establish passing evidence. CI runs its selected checks in its own environment.

The local `check` job saves a fingerprint after all its commands succeed. It includes the exact Git tree, selected commands, Node version, OS, architecture and CI, Domos, Cua, browser, Node and Vitest test settings. The push gate reuses this evidence only when the fingerprint matches. A changed tree, command plan or test environment runs the gate again. Missing or invalid evidence also runs the gate. CI does not read this local evidence.

## Before a push

Use `git push` normally. `.githooks/pre-push` runs `pnpm verify --push` for each updated ref. It compares the remote tip with the local commit and checks that commit in a temporary directory. A new ref checks its complete tree. Version tags select full local validation. Deleting a ref needs no code checks.

The push gate runs or reuses the selected `check` job: verification contracts, lint, type checking and the selected unit tests. Browser, desktop, packaging, native and sandbox jobs run in CI. The hook prints the pending jobs. Run `pnpm verify --job <name>` to perform a selected deeper check before pushing.

The hook is installed by the root `prepare` script. The current repository setting can be read with:

```sh
git config --local --get core.hooksPath
```

It must return `.githooks`.

## CI

`.github/ci.mjs` owns change selection, test files, build commands, arguments and job budgets. CI passes its Git selection to the same `pnpm verify --job <name>` entry. Workflow files provide operating systems, display services, sandbox prerequisites, shards and artifact uploads. Vitest uses two workers. Browser and desktop suites use one worker per runner.

Changed desktop test files enter the selected desktop command once. File-preview and shared attachment changes also select the desktop file workflow. Packaged identity tests retain their installer prerequisite.

Generic Web tests run on two Linux shards. Playwright partitions individual tests with `fullyParallel`; each runner still executes one test at a time. Runtime coordination selects Linux native checks. Harness, native computer and desktop boundaries retain three-platform native checks. Computer input runs on Windows and macOS. Its `@input` Web cases verify real pointer, keyboard, scrolling and recovery behavior. Native desktop tests remain serial.

Ordinary push and PR matrices stop their remaining entries after a failure. Manual full validation collects every matrix result. New runs cancel old runs for the same workflow and ref. Job timeouts bound each run. The result job always reports selected checks. A scope omission is not a passing test. Failed, cancelled and unexpectedly skipped checks fail the gate.

CI execution changes select CI contract tests and CI-script lint. Product changes mixed into that scope use their normal selection. Memory and API logic select the base check gate. Web, desktop, input, packaging and sandbox jobs each require their affected boundary. Runtime or Harness changes do not imply installer or Docker changes. Dependencies, other shared configuration, unknown paths and unavailable Git comparisons select full validation. Manual runs and version tags also select full validation.

Release tags do not start a second Checks workflow. Release requires a successful main-push Checks run for the same commit. It then builds and tests images, packages Windows, and creates a release draft from those artifacts. See [Windows releases](windows-release.md).

Dependency installation uses the pnpm store cache in Checks, Computer input and Release. The cache key includes the runner OS and architecture, plus hashes of `pnpm-lock.yaml` and `.node-version`. Each job still installs with the frozen lockfile and runs its selected checks.

For the same base, tree and execution platform, local and CI plans must match. A push containing several commits uses the remote tip as its base. It can therefore select more checks than a single staged commit.

Node mismatch, failed commands, terminated processes and missing requested checks return failure. Linux owns sandbox verification. Windows owns desktop packaging. An explicit `--job` request fails on an incompatible host. A successful local check permits the push; it does not complete the CI gate. The CI result requires every selected job to succeed for the same commit.

## Regression evidence

`.github/ci.test.mjs` rejects GUI and packaging fanout from business or CI-only changes. `.github/verify.test.mjs` checks plan coverage, process failures, staged snapshots and real pushes to a temporary local remote. It compares local and CI plans, verifies exact-tree reuse and environment invalidation, and confirms that repeated failed checks leave the remote tip unchanged.

`apps/web/test/drafts.spec.ts` delays the actual IndexedDB write before checking attachment removal across reload. `.github/desktop-startup.test.mjs` observes Electron readiness before and after the official test connection starts.

`apps/desktop/test/files.spec.ts` checks the native decoder error before asserting the visible media notice. The same workflow verifies playback, seeking, downloads and cleanup. A missing notice with a confirmed decoder error is a product failure.

Desktop GUI tests use the shared `launchElectron` fixture. Playwright writes each Electron context to an `electron-*` trace directory while it runs. This preserves page snapshots, screenshots and input events even when the application closes itself. Passing tests remove these context traces. Open a retained directory with `pnpm exec playwright show-trace <directory>`. The runner's `trace.zip` records test calls separately. Use both when an interaction fails.

File summary tests keep an active read across a Bot directory update and check removal separately. The PDF browser workflow delays the file response, creates another Bot, and requires the original thumbnail to appear. This verifies cache ownership through a real directory event.

Historical fault injection runs only in temporary copies. Keep its failure reason and restored result in the local specification evidence. Do not retain faulty product implementations.
