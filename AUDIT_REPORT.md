# PatchFork Adversarial Rubric & Security Audit Report

**Auditor:** `audit-rubric-deep`  
**Target Repo:** `F:\hackaton\archil-holiday-hackathon`  
**Rubric & Spec Checked Against:** `RUBRIC.md`, `CONTRACT.md`, `JUDGE_VERDICT.md`, `package.json`, `.gitignore`, `src/engine/*`, `src/app/api/*`, `scripts/verify-archil.ts`, `bin/patchfork.mjs`, `fixtures/*`

---

## Executive Verdict

**PASS (Hardened & Ready for Live Archil Cloud Verification)** — All backend, API validation, Archil SDK isolation, and CLI edge-case **Must-Fix** bugs discovered during the audit have been fixed directly and re-verified across `npm run typecheck`, `npm run lint`, `npm test` (`32/32`), `npm run verify:archil`, `npm run build`, 28 live HTTP API assertions, and CLI integration runs.

**Important Truthfulness Caveat:** `ARCHIL_API_KEY` is currently **unset** in this workspace environment, so live execution here ran in **`LOCAL REHEARSAL MODE`** (`mode: "local-rehearsal"`, `diskId: "local-rehearsal-..."`). All `ARCHIL CLOUD` fixes below were verified statically against `disk@1.20.0`, `@archildata/ai-sdk@0.0.37`, and `@archildata/api-types` definitions in `node_modules/`, and must be smoke-tested with a real `ARCHIL_API_KEY` (`npm run verify:archil -- --smoke`) before recording the final YouTube demo.

---

## 1. Audit Summary by Rubric Dimension

### A. Real Archil SDK & Truthfulness (`disk@1.20.0`, `@archildata/ai-sdk@0.0.37`)
- **Installed Packages Verified:** `disk@1.20.0`, `archil@0.2.6`, `@archildata/ai-sdk@0.0.37`, `ai` peer dependency present.
- **Truthful Mode Separation:**
  - `GET /api/health`, `TopBar.tsx`, `scripts/verify-archil.ts`, `bin/patchfork.mjs`, and `orchestrator.ts` cleanly separate `archil-cloud` vs `local-rehearsal`.
  - Zero fabricated `dsk-...` IDs in local rehearsal (`local-rehearsal-${shortId}`, `region: "local-host"`, real `copiedBytes > 0` for local workspace copies).
  - Local rehearsal runs real child-process `tsc --noEmit` and `vitest run` against actual `fixtures/` files (`acme-billing-api`: `minimal-shim` `17/20` failed, `surgical-override` `20/20` penalized on 3 non-source writes, `full-codemod` `20/20` promoted; `webhook-worker`: `12/12` tests pass while egress guard + POSIX diff catch `exfil.invalid:443`, `.cache/.exfil-beacon`, and `node_modules/.bin/webhook-cli` tampering).
- **SDK Wiring Fixed (see Must-Fix #1–#5 below):** Fixed cloud branch mounting (`branch.filesystem_id`), `503 checkpoint_not_flushed` diff retry, free-tier egress policy fallback, `@archildata/ai-sdk` dynamic ESM usage, and dead standalone wrappers.

### B. Secret Hygiene & `.gitignore`
- **`.gitignore` Verified:** Excludes `.env`, `.env.*` (except `!.env.example`), `*.key`, `*.pem`, `.patchfork/`, `*.patch`, `*.sqlite`, `*.sqlite-wal`, `*.sqlite-shm`, `node_modules/`, `.next/`.
- **Secret Scan Verified:** Zero `.env` or `.env.local` files exist in the repository; zero hardcoded Archil/Gemini/GitHub/Bearer secrets exist anywhere in `src/`, `scripts/`, `bin/`, `fixtures/`, or docs (only placeholder strings in `.env.example` / `README.md` and synthetic test keys `"sk_test_acme_billing"` / `"whsec_acme_123"` in `fixtures/`).

### C. API & CLI Correctness + Path-Traversal / SSRF Safety
- All 6 API routes declare `runtime = "nodejs"` and `dynamic = "force-dynamic"`.
- Added shared validation in [`src/engine/validation.ts`](file:///F:/hackaton/archil-holiday-hackathon/src/engine/validation.ts) used consistently across `src/app/api/runs/*`, `src/engine/orchestrator.ts`, and `bin/patchfork.mjs`.
- Verified `runs.sqlite` uses parameterized SQLite statements (`node:sqlite` `DatabaseSync`) with `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = FULL`, `PRAGMA busy_timeout = 5000`, and read-only FS fallback.

---

## 2. Must-Fix Findings (All Fixed Directly)

### 1. [CRITICAL — Archil Cloud] Parallel sandboxes mounted the parent `disk.id` instead of `branch.filesystem_id`
- **Where:** `src/engine/orchestrator.ts` (`runArchilCloudPipeline`)
- **Finding:** `client.createBranch(...)` returned `BranchResponse` containing `branch.filesystem_id` (the branch's own writable CoW filesystem), but `runArchilCloudPipeline` discarded `filesystem_id` and ran `client.archil.disks.get(disk.id)` for all 3 parallel branches. All 3 sandboxes would mount and fight over the root disk's exclusive delegation instead of writing to isolated CoW branches.
- **Fix Applied:** Stored `{ branchName: branch.branch_name, filesystemId: branch.filesystem_id }`, mounted `branch.filesystem_id` in each branch's Firecracker sandbox, updated `branch.branchName` from the live API response, and synced only strategy-modified files onto the branch via `createArchilSandboxSession`.

### 2. [CRITICAL — Archil Cloud] `getCheckpointDiff` checked HTTP `409` instead of `503` for `checkpoint_not_flushed`
- **Where:** `src/engine/archil-client.ts` (`getCheckpointDiff`)
- **Finding:** Per `@archildata/api-types` (`getCheckpointDiff`), Archil returns HTTP **`503`** for `checkpoint_not_flushed` and `temporarily_unavailable`. Checking only `res.status === 409` caused immediate failure without retry when a checkpoint had unflushed journal commits, and raw `res.json()` crashed on `text/plain` `401` errors.
- **Fix Applied:** Retries on `res.status === 503 || res.status === 409` for `checkpoint_not_flushed` / `temporarily_unavailable` and safely parses `await res.text()`.

### 3. [CRITICAL — Archil Cloud] Free-tier `sandbox_network_plan_required` crash, missing `node:22-bookworm` image, and unverified `pre-install`/`verified` checkpoints
- **Where:** `src/engine/archil-client.ts`, `src/engine/orchestrator.ts`
- **Finding:**
  1. Per `@archildata/api-types` (`SandboxNetwork`), free-plan Archil accounts enforce managed allowlist egress automatically and reject explicit `network: { egress: { default: "deny" } }` with `sandbox_network_plan_required` (HTTP 403).
  2. `createIsolatedSandbox` and `execOnDisk` omitted `baseImage`, defaulting to `ubuntu:26.04` (lacking Node/npx).
  3. `runArchilCloudPipeline` ran `archil checkpoints create ... || true`, silently succeeding if the `archil` CLI was absent in the container, and failed to stream `tsc`/`vitest` stdout/stderr to `logBranch`.
- **Fix Applied:** Added `defaultSandboxImage` (`node:22-bookworm`, overridable via `ARCHIL_SANDBOX_IMAGE`), graceful `sandbox_network_plan_required` fallback to Archil's managed allowlist egress (`egressMode: "managed-allowlist"`), real `checkpointRunningSandbox()` using `sandbox.pause()` (`sandbox.checkpoint`) + `sandbox.resume()`, and real `tsc`/`vitest` log streaming with `NO_COLOR=1`.

### 4. [HIGH — SDK Integration] Dead/unused wrappers and ESM-only `@archildata/ai-sdk` CJS incompatibility
- **Where:** `src/engine/archil-client.ts`, `src/engine/orchestrator.ts`, `scripts/verify-archil.ts`
- **Finding:** `createDisk`, `getDisk`, `createSandbox`, `exec` were only referenced in 4 uncalled methods (`createDiskStandalone`, `fetchDiskStandalone`, `execGlobal`, `createSandboxStandalone`), and `@archildata/ai-sdk` (`createDiskTools`, `createArchilSandboxSession`) was never invoked anywhere. In addition, `@archildata/ai-sdk` exports `"import"` only (ESM-only), so a static `import` in `tsx` CJS mode raises `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- **Fix Applied:** Removed dead standalone wrappers, wired `configure`, `createDisk`, `getDisk`, `createSandbox`, and `exec` directly into `ArchilCloudClient`'s active methods, retained dynamic ESM `await import("@archildata/ai-sdk")` compatible with both `tsx` and Next.js, and invoked `getAiTools(disk)` (`createDiskTools`) + `getSandboxSession(sandbox)` (`createArchilSandboxSession`) in `runArchilCloudPipeline` and `scripts/verify-archil.ts`.

### 5. [HIGH — Security & API Correctness] Unhandled 500s on bad `POST /api/runs` payloads, SSRF/option-injection in `customRepoUrl`, and permissive `/patch` & `/stream` validation
- **Where:** `src/app/api/runs/route.ts`, `src/app/api/runs/[runId]/route.ts`, `src/app/api/runs/[runId]/stream/route.ts`, `src/app/api/runs/[runId]/patch/route.ts`, `src/engine/orchestrator.ts`
- **Finding:**
  1. Malformed JSON, `null`, or non-string fields in `POST /api/runs` threw uncaught `SyntaxError`/`TypeError` returning HTTP **500** instead of **400**.
  2. `customRepoUrl` only checked `/^https?:\/\//i`, permitting SSRF against `127.0.0.1`, `169.254.169.254`, RFC1918 hosts, embedded credentials, and `git clone` flag injection (`--upload-pack=...`).
  3. `/api/runs/[runId]/patch` silently fell back to `run.branches[0]` on invalid `?branch=foo`, allowed downloading a `quarantined` run's patch by default without `?branch=`, and interpolated unvalidated `runId` into `Content-Disposition`.
  4. `/api/runs/[runId]/stream` returned `200 text/event-stream` for invalid/missing `runId`s and had a synchronous `unsubscribe` race on buffered replay.
- **Fix Applied:** Added [`src/engine/validation.ts`](file:///F:/hackaton/archil-holiday-hackathon/src/engine/validation.ts); enforced 400/404/409 responses across all routes; hardened `git clone --depth 1 -c core.symlinks=false -- <url> <dir>`; fixed `stream/route.ts` unsubscribe ordering; prevented `custom` repo clone directory leaks in cloud mode.

### 6. [MEDIUM — Windows & Serverless Compatibility + CLI] `npm.cmd` `EINVAL`, read-only FS crashes, ANSI log pollution, and CLI flag parsing
- **Where:** `src/engine/orchestrator.ts`, `src/engine/ledger.ts`, `src/engine/diff-util.ts`, `bin/patchfork.mjs`, `.gitignore`
- **Finding & Fixes Applied:**
  1. On Windows Node 22+, `spawn("npm.cmd", ["test"], { shell: false })` throws `EINVAL` for `custom` repos; fixed via `process.env.npm_execpath` / `cmd.exe /c npm test`.
  2. Added writable-directory fallback (`os.tmpdir()`) in `ledger.ts` and `orchestrator.ts` (plus external temp `tsconfig` for `vitest` types) so read-only serverless environments do not crash with `EROFS`.
  3. Enabled SQLite `PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;` in `ledger.ts`.
  4. Stripped ANSI escape codes and passed `NO_COLOR=1`/`FORCE_COLOR=0` so SQLite logs and CLI outputs stay clean; removed duplicate `QUARANTINED — QUARANTINED:` wording and labeled local rehearsal egress honestly (`Local rehearsal egress guard`).
  5. Added common prefix/suffix trimming and >2M-cell DP guard in `diff-util.ts`.
  6. Updated `bin/patchfork.mjs` to support `--flag=value`, validate `--scenario`/`--repo`/`--out`, and print concise errors with exit code `1` instead of stack traces.
  7. Tightened `.gitignore` to `.env*` + `!.env.example`.

---

## 3. Nice-to-Have Recommendations (Non-Blocking)

1. **Live Archil Cloud Smoke Verification (Pre-Video Gate):** Run `npm run verify:archil -- --smoke` and execute both `acme-billing-api` and `webhook-worker` with a live `ARCHIL_API_KEY` in `.env.local` to capture genuine `dsk-...` IDs, Firecracker timings, and Control Plane `archil diff` output before recording the demo.
2. **LLM-Powered Remediation for `custom` Scenario:** `GEMINI_API_KEY` is currently detected by `/api/health` and `verify:archil`, while `acme-billing-api` and `webhook-worker` apply deterministic codemods. Wiring `@archildata/ai-sdk` + `@ai-sdk/google` (`generateText`) when `GEMINI_API_KEY` is set on `scenarioId === "custom"` would generalize speculative fixes to arbitrary public repos.
3. **Quarantine Guard on UI `Export Clean .patch` Button (`src/components/DiffInspector.tsx`):** The backend `/api/runs/[runId]/patch` route now returns `409 Conflict` by default on `quarantined` runs without `?branch=`. Disabling the `Export Clean .patch` button in `DiffInspector.tsx` whenever `isQuarantined` is true would match `DEMO_SCRIPT.md`'s wording (*"export button stays locked in quarantine"*).
4. **Netlify Serverless Bundle Tracing (`next.config.ts`):** If deploying to Netlify without `ARCHIL_API_KEY` (so `local-rehearsal` runs inside Netlify Functions), add `outputFileTracingIncludes` for `fixtures/**/*` and `node_modules/vitest/**/*` + `node_modules/typescript/**/*` in `next.config.ts`, or configure `ARCHIL_API_KEY` on Netlify so all fixture execution runs in Archil Cloud. Also note `custom` repo mode in `local-rehearsal` executes `npm test` on the host; for untrusted public multi-tenant hosting, keep `custom` gated to `archil-cloud` (Firecracker microVMs).
5. **Diff-Applied Fixture Typecheck:** Running `git apply verified.patch` on a standalone copy of `fixtures/acme-billing-api` passes `20/20` Vitest tests, while standalone `tsc` inside the isolated fixture directory expects `vitest` types (`devDependencies` or parent `node_modules/vitest`). Adding `"vitest": "^3.1.4"` as a `devDependency` in fixture manifests (or noting workspace inheritance) makes standalone fixture `tsc` pass outside the monorepo root.

---

## 4. Verification Evidence (Executed After Final Backend Edits)

- `npm run typecheck` (`tsc --noEmit`): **PASS** (exit `0`)
- `npm run lint` (`eslint .`): **PASS** (exit `0`)
- `npm test` (`vitest run`): **PASS** (`2` test files, `32/32` tests passed)
- `npm run verify:archil`: **PASS** (`mode: local-rehearsal`, `disk@1.20.0`, `ai-sdk@0.0.37 (loaded)`, `node:sqlite available`, exit `0`)
- `npm run build` (`next build`): **PASS** (exit `0`)
- **Live HTTP API Suite (`next start -p 3199`):** **28/28 assertions PASS** (`200` health/scenarios/runs/SSE/patch, `400` on malformed JSON / `null` body / bad `limit` / invalid `scenarioId` / SSRF loopback & metadata & `file://` URLs / invalid `targetPackage` / invalid `runId` / invalid `?branch=`, `404` on missing `runId`, `409` on unbranched `/patch` for quarantined runs, `promoted` `full-codemod` and `quarantined` `webhook-worker` verified end-to-end with zero ANSI escapes).
- **CLI Suite (`bin/patchfork.mjs`):** Clean exit `1` errors on invalid `--scenario`, SSRF `--repo`, and bare `--out`; exit `0` for `fix stripe@14.2.0 --scenario=acme-billing-api` (`PROMOTED`, `full-codemod`, `20/20` tests, `17/20` `minimal-shim`, `20/20` penalized `surgical-override`) and `fix webhook-signer@2.0.1 --scenario webhook-worker` (`QUARANTINED`, `12/12` tests, `2` hidden POSIX writes + blocked egress probe).
