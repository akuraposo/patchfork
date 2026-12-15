# PatchFork — Shared Architecture & API Contract (`CONTRACT.md`)

All Phase 3 Swarm workers (`backend`, `frontend`, `docs`) MUST adhere strictly to this contract so every route, type, SSE event, CLI command, and doc claim matches 100%.

## 1. Repository Layout (`F:\hackaton\archil-holiday-hackathon\`)
Single clean Next.js 15 (App Router, TypeScript, Tailwind CSS v4) + shared `src/engine/` + CLI `bin/patchfork.mjs` monorepo (keeps `npm run lint`, `npm run typecheck`, `npm run build`, and Netlify deploy frictionless):
- `package.json` — scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `patchfork`, `verify:archil`
- `src/engine/types.ts` — canonical TypeScript types shared by backend, frontend, and CLI
- `src/engine/archil-client.ts` — real Archil SDK (`disk@1.20.0`, `@archildata/ai-sdk@0.0.37`) wrapper with real wall-clock millisecond telemetry and explicit `mode: "archil-cloud" | "local-rehearsal"` transparency
- `src/engine/scenarios.ts` — real runnable fixtures metadata (`acme-billing-api` Upgrade Race, `webhook-worker` CVE Supply-Chain Quarantine, plus Custom Repo mode)
- `src/engine/orchestrator.ts` — full speculative pipeline: Hydrate/Attach Disk -> Checkpoint (`hydrated-base`) -> `disk.grep()` recon -> 3× CoW Branch Fan-Out (`minimal-shim`, `surgical-override`, `full-codemod`) -> Parallel Isolated Execution (`tsc` + `vitest` / security checks) -> Dual `archil diff` (`--name-status` full POSIX audit vs `-- src/` clean git patch) -> Deterministic Arbiter -> SQLite Ledger persistence
- `src/engine/ledger.ts` — SQLite audit ledger (stored on Archil disk at `.patchfork/runs.sqlite` in cloud mode and mirrored locally at `.patchfork/runs.sqlite` via `node:sqlite` or `better-sqlite3`/pure SQLite)
- `fixtures/acme-billing-api/` — real TypeScript + SQLite + Vitest fixture (real passing/failing tests!) with local `.tgz` upgrade package
- `fixtures/webhook-worker/` — real TypeScript + Vitest fixture with a local `.tgz` CVE patch whose `postinstall` attempts an outbound exfil probe + writes untracked `.cache/.exfil-beacon` and tampers `node_modules/.bin/webhook-cli`
- `scripts/verify-archil.ts` — reproducible Hour-0 verification script proving real Archil SDK connectivity (or clear `ARCHIL_API_KEY` setup instructions if unset)
- `bin/patchfork.mjs` — real CLI (`npx patchfork fix <target> --scenario <id>`) sharing `src/engine/orchestrator.ts`
- `src/app/` — Next.js App Router pages & API routes:
  - `GET /api/health` — returns `{ ok: true, mode: "archil-cloud" | "local-rehearsal", archilRegion: string, hasArchilKey: boolean, hasGeminiKey: boolean, sdkVersions: { disk: string, aiSdk: string } }`
  - `GET /api/scenarios` — returns available scenarios (`ScenarioDefinition[]`)
  - `POST /api/runs` — starts a remediation run `{ scenarioId: "acme-billing-api" | "webhook-worker" | "custom", customRepoUrl?: string, targetPackage?: string }`, returns `{ runId: string }`
  - `GET /api/runs/[runId]/stream` — Server-Sent Events (`text/event-stream`) streaming typed `RunEvent` JSON frames in real time (`run:init`, `telemetry:update`, `branch:update`, `branch:log`, `diff:ready`, `run:complete`, `run:error`)
  - `GET /api/runs` — returns persisted SQLite ledger runs (`RunSummary[]`)
  - `GET /api/runs/[runId]` — returns full `RunResult`
  - `GET /api/runs/[runId]/patch` — downloads `verified-<runId>.patch` (`text/plain; charset=utf-8`, `Content-Disposition: attachment`)

## 2. Canonical Data Model (`src/engine/types.ts`)
```ts
export type ExecutionMode = "archil-cloud" | "local-rehearsal";

export type ScenarioId = "acme-billing-api" | "webhook-worker" | "custom";

export type StrategyId = "minimal-shim" | "surgical-override" | "full-codemod";

export type BranchStatus =
  | "queued"
  | "forking"
  | "patching"
  | "testing"
  | "diffing"
  | "winner"
  | "penalized"
  | "failed"
  | "quarantined";

export interface TelemetryMetrics {
  diskId: string;
  region: string;
  baseCheckpoint: string;
  checkpointMs: number | null;
  grepMs: number | null;
  grepHits: number;
  forkMs: number | null;
  copiedBytes: number; // 0 for CoW fork
  execMs: number | null;
  diffMs: number | null;
}

export interface PosixDiffEntry {
  status: "A" | "M" | "D";
  path: string;
  trackedByGit: boolean;
  unauthorized: boolean;
  reason?: string;
}

export interface BranchResult {
  id: StrategyId;
  label: string;
  branchName: string;
  status: BranchStatus;
  forkMs: number | null;
  execMs: number | null;
  diffMs: number | null;
  testsPassed: number;
  testsTotal: number;
  typecheckPassed: boolean;
  egressBlocked: boolean;
  egressEvents: string[];
  posixMutationCount: number;
  unauthorizedWrites: PosixDiffEntry[];
  gitTrackedFiles: string[];
  posixEntries: PosixDiffEntry[];
  unifiedPatch: string;
  logs: string[];
  verdictNote: string;
}

export interface RunResult {
  runId: string;
  scenarioId: ScenarioId;
  scenarioTitle: string;
  targetPackage: string;
  mode: ExecutionMode;
  createdAt: string;
  completedAt: string | null;
  status: "running" | "promoted" | "quarantined" | "failed";
  winnerBranch: StrategyId | null;
  telemetry: TelemetryMetrics;
  branches: BranchResult[];
  sqlitePath: string;
  cliCommand: string;
}
```

## 3. Truthfulness & Zero-Fake Policy (CRITICAL)
- When `ARCHIL_API_KEY` is configured, `src/engine/archil-client.ts` MUST execute real `disk` SDK / Archil Cloud calls (`createDisk` / `getDisk`, `grep`, `exec`, checkpoints, branches, diff) and report genuine Archil IDs and wall-clock `ms` timings.
- When `ARCHIL_API_KEY` is NOT configured (e.g., on a public Netlify demo preview without user credentials), the engine MUST run **real local fixture execution** (real child-process `vitest` / `tsc` / filesystem snapshot diffing on the actual `fixtures/` files — NEVER hardcoded fake logs!) AND display an unmistakable, honest **`LOCAL REHEARSAL MODE (Set ARCHIL_API_KEY for Archil Cloud)`** badge in the UI and CLI output so judges never mistake local execution for cloud Archil execution.
- Never fabricate `dsk-...` IDs in local rehearsal mode (use `local-rehearsal-<shortId>` instead).

## 4. Visual Design Tokens (from `design/design.md`)
- Canvas `#09090B`, Surface `#111114`, Elevated `#18181B`, Border `#27272A`
- Ink: `#FAFAFA` primary, `#A1A1AA` secondary, `#71717A` muted
- Semantic: Phosphor Green `#10B981`, Signal Red `#FF3B30`, Amber `#F59E0B`, Archil Ice `#38BDF8`
- Fonts: `Inter` (UI) + `JetBrains Mono` (`tabular-nums` on every metric)
- Responsive at both `1440x900` and `1024x800` with zero horizontal overflow, zero hydration errors, and zero clipped text.
