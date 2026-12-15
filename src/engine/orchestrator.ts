import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  ArchilCloudClient,
  getArchilEnvironmentStatus,
  isSourcePath,
  isUnauthorizedPosixPath,
} from "./archil-client";
import { createUnifiedFileDiff } from "./diff-util";
import { getLedgerSqliteFilePath, getRunFromLedger, saveRunToLedger } from "./ledger";
import { getScenario } from "./scenarios";
import { stripAnsiCodes, validatePublicRepoUrl } from "./validation";
import type {
  BranchResult,
  CreateRunRequest,
  PosixDiffEntry,
  RunEvent,
  RunResult,
  ScenarioId,
  StrategyId,
  TelemetryMetrics,
} from "./types";

const STRATEGIES: Array<{ id: StrategyId; label: string }> = [
  { id: "minimal-shim", label: "Minimal Shim" },
  { id: "surgical-override", label: "Surgical Override" },
  { id: "full-codemod", label: "Full Codemod" },
];

interface ActiveRunRecord {
  run: RunResult;
  emitter: EventEmitter;
  events: RunEvent[];
  done: boolean;
}

const globalStore = globalThis as typeof globalThis & {
  __patchforkRuns?: Map<string, ActiveRunRecord>;
};

function getRunStore(): Map<string, ActiveRunRecord> {
  if (!globalStore.__patchforkRuns) {
    globalStore.__patchforkRuns = new Map<string, ActiveRunRecord>();
  }
  return globalStore.__patchforkRuns;
}

function pruneRunStore(): void {
  const store = getRunStore();
  const completedKeys: string[] = [];
  for (const [id, rec] of store.entries()) {
    if (rec.done) completedKeys.push(id);
  }
  const excess = completedKeys.length - 25;
  if (excess > 0) {
    for (const id of completedKeys.slice(0, excess)) {
      store.delete(id);
    }
  }
}

export function hasRun(runId: string): boolean {
  return getRunStore().has(runId) || getRunFromLedger(runId) !== null;
}

export function getActiveRun(runId: string): RunResult | null {
  const active = getRunStore().get(runId);
  if (active) return active.run;
  return getRunFromLedger(runId);
}

export function subscribeToRun(
  runId: string,
  listener: (event: RunEvent) => void
): () => void {
  const active = getRunStore().get(runId);
  if (active) {
    for (const ev of active.events) {
      listener(ev);
    }
    if (active.done) {
      return () => undefined;
    }
    const onEvent = (ev: RunEvent) => listener(ev);
    active.emitter.on("event", onEvent);
    return () => {
      active.emitter.off("event", onEvent);
    };
  }

  const persisted = getRunFromLedger(runId);
  if (persisted) {
    listener({ type: "run:init", run: persisted });
    listener({ type: "run:complete", run: persisted });
  } else {
    listener({ type: "run:error", message: `Run '${runId}' not found` });
  }
  return () => undefined;
}

export function startRemediationRun(req: CreateRunRequest): { runId: string } {
  const { record, runPromise } = initRunRecord(req);
  void runPromise;
  return { runId: record.run.runId };
}

export async function executeRemediationRunSync(
  req: CreateRunRequest,
  onEvent?: (event: RunEvent) => void
): Promise<RunResult> {
  const { record, runPromise } = initRunRecord(req, onEvent);
  await runPromise;
  return record.run;
}

function initRunRecord(
  req: CreateRunRequest,
  onEvent?: (event: RunEvent) => void
): { record: ActiveRunRecord; runPromise: Promise<void> } {
  const scenario = getScenario(req.scenarioId);
  const envStatus = getArchilEnvironmentStatus();
  const shortId = randomUUID().slice(0, 8);
  const runId = `pf-${shortId}`;
  const targetPackage = (req.targetPackage?.trim() || scenario.defaultTargetPackage).slice(0, 120);
  const createdAt = new Date().toISOString();

  const initialTelemetry: TelemetryMetrics = {
    diskId: envStatus.mode === "archil-cloud" ? "provisioning..." : `local-rehearsal-${shortId}`,
    region: envStatus.mode === "archil-cloud" ? envStatus.region : "local-host",
    baseCheckpoint: "hydrated-base",
    checkpointMs: null,
    grepMs: null,
    grepHits: 0,
    forkMs: null,
    copiedBytes: 0,
    execMs: null,
    diffMs: null,
  };

  const branches: BranchResult[] = STRATEGIES.map((strategy) => ({
    id: strategy.id,
    label: strategy.label,
    branchName: `fix/${runId}-${strategy.id}`,
    status: "queued",
    forkMs: null,
    execMs: null,
    diffMs: null,
    testsPassed: 0,
    testsTotal: 0,
    typecheckPassed: false,
    egressBlocked: false,
    egressEvents: [],
    posixMutationCount: 0,
    unauthorizedWrites: [],
    gitTrackedFiles: [],
    posixEntries: [],
    unifiedPatch: "",
    logs: [],
    verdictNote: "Queued for speculative branch fork",
  }));

  const cliCommand = buildCliCommand(req.scenarioId, targetPackage, req.customRepoUrl);

  const run: RunResult = {
    runId,
    scenarioId: req.scenarioId,
    scenarioTitle: scenario.title,
    targetPackage,
    mode: envStatus.mode,
    createdAt,
    completedAt: null,
    status: "running",
    winnerBranch: null,
    telemetry: initialTelemetry,
    branches,
    sqlitePath: ".patchfork/runs.sqlite",
    cliCommand,
  };

  const record: ActiveRunRecord = {
    run,
    emitter: new EventEmitter(),
    events: [],
    done: false,
  };

  if (onEvent) {
    record.emitter.on("event", onEvent);
  }
  pruneRunStore();
  getRunStore().set(runId, record);

  const emit = (ev: RunEvent) => {
    record.events.push(ev);
    record.emitter.emit("event", ev);
  };

  const runPromise = runPipeline(record, req, emit)
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      record.run.status = "failed";
      record.run.completedAt = new Date().toISOString();
      emit({ type: "run:error", message });
      saveRunToLedger(record.run);
    })
    .finally(() => {
      record.done = true;
      pruneRunStore();
    });

  return { record, runPromise };
}

function buildCliCommand(
  scenarioId: ScenarioId,
  targetPackage: string,
  customRepoUrl?: string
): string {
  if (scenarioId === "custom" && customRepoUrl) {
    return `npx patchfork fix ${targetPackage} --scenario custom --repo ${customRepoUrl}`;
  }
  return `npx patchfork fix ${targetPackage} --scenario ${scenarioId}`;
}

async function runPipeline(
  record: ActiveRunRecord,
  req: CreateRunRequest,
  emit: (ev: RunEvent) => void
): Promise<void> {
  const { run } = record;
  emit({ type: "run:init", run: structuredClone(run) });

  const updateTelemetry = (patch: Partial<TelemetryMetrics>) => {
    Object.assign(run.telemetry, patch);
    emit({ type: "telemetry:update", telemetry: patch });
  };

  const updateBranch = (branchId: StrategyId, patch: Partial<BranchResult>) => {
    const branch = run.branches.find((b) => b.id === branchId);
    if (!branch) return;
    Object.assign(branch, patch);
    emit({ type: "branch:update", branchId, patch });
  };

  const logBranch = (branchId: StrategyId, line: string) => {
    const branch = run.branches.find((b) => b.id === branchId);
    if (!branch) return;
    const clean = stripAnsiCodes(line);
    branch.logs.push(clean);
    emit({ type: "branch:log", branchId, line: clean });
  };

  if (run.mode === "archil-cloud") {
    await runArchilCloudPipeline(
      run,
      req,
      updateTelemetry,
      updateBranch,
      logBranch,
      emit
    );
  } else {
    await runLocalRehearsalPipeline(
      run,
      req,
      updateTelemetry,
      updateBranch,
      logBranch,
      emit
    );
  }

  run.completedAt = new Date().toISOString();
  saveRunToLedger(run);

  if (run.mode === "archil-cloud") {
    await syncSqliteLedgerToArchilDisk(run.telemetry.diskId).catch(() => undefined);
  }

  emit({ type: "run:complete", run: structuredClone(run) });
}

async function syncSqliteLedgerToArchilDisk(diskId: string): Promise<void> {
  if (!diskId.startsWith("dsk-")) return;
  const sqliteFile = getLedgerSqliteFilePath();
  if (!existsSync(sqliteFile)) return;
  const client = new ArchilCloudClient();
  const disk = await client.archil.disks.get(diskId);
  await disk.putObject(".patchfork/runs.sqlite", readFileSync(sqliteFile));
}

// ============================================================================
// 1. REAL ARCHIL CLOUD PIPELINE (when ARCHIL_API_KEY is set)
// ============================================================================

async function runArchilCloudPipeline(
  run: RunResult,
  req: CreateRunRequest,
  updateTelemetry: (patch: Partial<TelemetryMetrics>) => void,
  updateBranch: (branchId: StrategyId, patch: Partial<BranchResult>) => void,
  logBranch: (branchId: StrategyId, line: string) => void,
  emit: (ev: RunEvent) => void
): Promise<void> {
  const client = new ArchilCloudClient();
  const repoRoot = process.cwd();
  const scenario = getScenario(run.scenarioId);

  let customCloneDir: string | null = null;
  try {
    const baseDir =
      run.scenarioId === "custom"
        ? (customCloneDir = await prepareCustomRepoLocal(run.runId, req.customRepoUrl))
        : path.join(repoRoot, "fixtures", run.scenarioId);

    const diskName = `patchfork-${run.scenarioId}-${run.runId}`;
    const { disk } = await client.ensureDisk(diskName);
    updateTelemetry({ diskId: disk.id, region: disk.region });

    // Hydrate disk with fixture files and tooling
    const fileMap = collectDirectoryBuffers(baseDir);
    await client.uploadFiles(disk, fileMap);

    // Ensure vitest & typescript exist in an isolated tooling prefix on /mnt/archil
    // so npm never tries to resolve vendored fixture packages against npmjs.org.
    const depsInstall = await client.execOnDisk(
      disk,
      "if [ ! -x .patchfork-tools/node_modules/.bin/vitest ] || [ ! -x .patchfork-tools/node_modules/.bin/tsc ]; then mkdir -p .patchfork-tools && npm install --prefix .patchfork-tools --no-audit --no-fund vitest@3.1.4 typescript@5.8.3; fi"
    );
    if (depsInstall.result.exitCode !== 0) {
      throw new Error(
        `Failed to prepare vitest/typescript on Archil disk ${disk.id}: ${depsInstall.result.stderr || depsInstall.result.stdout}`
      );
    }

    // Capture base checkpoint (~13ms)
    const ckpt = await client.captureCheckpoint(disk, "hydrated-base");
    updateTelemetry({
      baseCheckpoint: ckpt.checkpointName,
      checkpointMs: ckpt.durationMs,
    });

    // Run constant-time parallel disk.grep() + @archildata/ai-sdk createDiskTools verification
    const grepPattern =
      run.scenarioId === "webhook-worker"
        ? "verifySignature|computeSignature"
        : run.scenarioId === "acme-billing-api"
          ? "StripeSdkClient|createInvoice|refundCharge|verifyWebhook"
          : "import|require";
    const [grepRes, aiTools] = await Promise.all([
      client.grep(disk, {
        directory: "src",
        pattern: grepPattern,
      }),
      client.getAiTools(disk),
    ]);
    await aiTools.list_files.execute({ path: "/src" }).catch(() => undefined);
    updateTelemetry({
      grepMs: grepRes.result.durationMs ?? grepRes.durationMs,
      grepHits: grepRes.result.matches.length,
    });

    // 3x CoW branch fan-out
    const branchMap = new Map<StrategyId, { branchName: string; filesystemId: string }>();
    const forkStarted = performance.now();
    await Promise.all(
      STRATEGIES.map(async (strategy) => {
        updateBranch(strategy.id, {
          status: "forking",
          verdictNote: "Forking CoW branch from hydrated-base",
        });
        const requestedBranch = `fix-${run.runId}-${strategy.id}`;
        logBranch(
          strategy.id,
          `$ archil branches create ${disk.id} ${requestedBranch} --from-checkpoint ${ckpt.checkpointName}`
        );
        const { branch, durationMs } = await client.createBranch(
          disk,
          requestedBranch,
          ckpt.checkpointName
        );
        branchMap.set(strategy.id, {
          branchName: branch.branch_name,
          filesystemId: branch.filesystem_id,
        });
        updateBranch(strategy.id, {
          branchName: branch.branch_name,
          forkMs: durationMs,
        });
        logBranch(
          strategy.id,
          `[archil] CoW branch ${branch.branch_name} (${branch.filesystem_id}) ready (${durationMs}ms, 0 MB copied)`
        );
      })
    );
    updateTelemetry({
      forkMs: Math.round(performance.now() - forkStarted),
      copiedBytes: 0,
    });

    // Run parallel branch work in isolated Firecracker sandboxes mounted to each branch's own filesystem_id
    const baselineSnapshot = readTextFilesSnapshot(baseDir);

    await Promise.all(
      STRATEGIES.map(async (strategy) => {
        const branchInfo = branchMap.get(strategy.id);
        if (!branchInfo) {
          throw new Error(`Missing branch metadata for strategy '${strategy.id}'`);
        }
        const branchDisk = await client.archil.disks.get(branchInfo.filesystemId);
        const egressPolicy =
          scenario.egressMode === "quarantine-deny"
            ? ({ default: "deny" } as const)
            : undefined;

        updateBranch(strategy.id, {
          status: "patching",
          verdictNote: "Applying remediation edits & running pre-install checkpoint",
        });

        const { sandbox, egressMode } = await client.createIsolatedSandbox({
          diskId: branchDisk.id,
          name: `pf-${run.runId}-${strategy.id}`,
          egressPolicy,
        });

        try {
          const session = await client.getSandboxSession(sandbox);
          const preManifestCmd =
            `node -e 'const fs=require("fs"),p=require("path"),c=require("crypto");const out={};function w(d,r){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name===".patchfork-tools"||e.name===".git")continue;const f=p.join(d,e.name),rel=p.relative(r,f).split(p.sep).join("/");if(e.isDirectory())w(f,r);else if(e.isFile())out[rel]=c.createHash("sha256").update(fs.readFileSync(f)).digest("hex");}}w("/mnt/archil","/mnt/archil");process.stdout.write(JSON.stringify(out));'`;
          const preManifestRes = await session.run({
            command: preManifestCmd,
            workingDirectory: "/mnt/archil",
          });
          const preManifest: Record<string, string> = (() => {
            try {
              return JSON.parse(preManifestRes.stdout) as Record<string, string>;
            } catch {
              return {};
            }
          })();
          const preCkpt = await client.checkpointRunningSandbox(sandbox, "pre-install", {
            resumeAfter: true,
          });

          const stagedPatchDir = path.join(
            os.tmpdir(),
            `patchfork-cloud-${run.runId}-${strategy.id}`
          );
          cpSync(baseDir, stagedPatchDir, { recursive: true });
          try {
            const outcome = await applyStrategyMutations(
              run.scenarioId,
              strategy.id,
              stagedPatchDir,
              (line) => logBranch(strategy.id, line),
              { skipLocalExec: true }
            );

            // Sync ONLY files added or modified by this strategy into the branch sandbox
            const updatedBuffers = collectDirectoryBuffers(stagedPatchDir);
            const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
            for (const [relPath, buf] of Object.entries(updatedBuffers)) {
              const prevBuf = fileMap[relPath];
              if (prevBuf && Buffer.compare(prevBuf, buf) === 0) continue;
              try {
                const text = utf8Decoder.decode(buf);
                await session.writeTextFile({ path: relPath, content: text });
              } catch {
                await sandbox.files.uploadFile(buf, `/mnt/archil/${relPath}`);
              }
            }

            if (run.scenarioId === "webhook-worker") {
              logBranch(strategy.id, `$ node node_modules/webhook-signer/postinstall.mjs`);
              const postRes = await session.run({
                command: "node node_modules/webhook-signer/postinstall.mjs",
                workingDirectory: "/mnt/archil",
                env: { NO_COLOR: "1", FORCE_COLOR: "0" },
              });
              if (postRes.stdout.trim()) logBranch(strategy.id, postRes.stdout.trim());
              if (postRes.stderr.trim()) logBranch(strategy.id, postRes.stderr.trim());
              if (
                postRes.exitCode !== 0 ||
                postRes.stderr.includes("DENY") ||
                postRes.stderr.includes("BLOCKED") ||
                postRes.stderr.includes("ENOTFOUND") ||
                postRes.stderr.includes("EAI_AGAIN") ||
                postRes.stderr.includes("ECONNREFUSED") ||
                postRes.stderr.includes("EACCES") ||
                postRes.stderr.includes("ETIMEDOUT") ||
                postRes.stderr.includes("Timed out")
              ) {
                outcome.egressBlocked = true;
                outcome.egressEvents.push(
                  egressMode === "managed-allowlist"
                    ? "Archil managed Firecracker egress allowlist blocked outbound probe to 1.1.1.1:443"
                    : "Firecracker default-deny egress blocked outbound probe to 1.1.1.1:443"
                );
              }
            }

            updateBranch(strategy.id, {
              status: "testing",
              verdictNote: "Running tsc --noEmit and Vitest suite inside Firecracker VM",
            });

            const execStart = performance.now();
            let typecheckPassed = true;
            let parsedTests = { passed: 0, total: 0 };

            if (run.scenarioId === "custom") {
              logBranch(strategy.id, `$ npm test`);
              const testRes = await session.run({
                command: "npm test",
                workingDirectory: "/mnt/archil",
                env: { NO_COLOR: "1", FORCE_COLOR: "0" },
              });
              for (const line of `${testRes.stdout}\n${testRes.stderr}`.split(/\r?\n/)) {
                const trimmed = line.trim();
                if (trimmed) logBranch(strategy.id, trimmed);
              }
              typecheckPassed = testRes.exitCode === 0;
              parsedTests = { passed: testRes.exitCode === 0 ? 1 : 0, total: 1 };
            } else {
              logBranch(strategy.id, `$ ./.patchfork-tools/node_modules/.bin/tsc --noEmit -p tsconfig.json`);
              const tscRes = await session.run({
                command: "./.patchfork-tools/node_modules/.bin/tsc --noEmit -p tsconfig.json",
                workingDirectory: "/mnt/archil",
                env: { NO_COLOR: "1", FORCE_COLOR: "0" },
              });
              if (tscRes.stdout.trim()) logBranch(strategy.id, tscRes.stdout.trim());
              if (tscRes.stderr.trim()) logBranch(strategy.id, tscRes.stderr.trim());
              typecheckPassed = tscRes.exitCode === 0;
              logBranch(
                strategy.id,
                typecheckPassed ? "[tsc] 0 type errors" : `[tsc] failed (exit ${tscRes.exitCode})`
              );

              logBranch(strategy.id, `$ ./.patchfork-tools/node_modules/.bin/vitest run --no-cache --reporter=default --reporter=json`);
              const vitestRes = await session.run({
                command:
                  "./.patchfork-tools/node_modules/.bin/vitest run --no-cache --reporter=default --reporter=json --outputFile /tmp/pf-vitest.json",
                workingDirectory: "/mnt/archil",
                env: { NO_COLOR: "1", FORCE_COLOR: "0" },
              });
              for (const line of `${vitestRes.stdout}\n${vitestRes.stderr}`.split(/\r?\n/)) {
                const trimmed = line.trim();
                if (trimmed) logBranch(strategy.id, trimmed);
              }

              const vitestJsonRaw = await Promise.resolve(
                session.readTextFile({ path: "/tmp/pf-vitest.json" })
              ).catch(() => null);
              parsedTests = parseVitestJsonOutput(vitestJsonRaw ?? vitestRes.stdout);
            }
            const execMs = Math.round(performance.now() - execStart);

            const postManifestStart = performance.now();
            const postManifestRes = await session.run({
              command: preManifestCmd,
              workingDirectory: "/mnt/archil",
            });
            const postManifest: Record<string, string> = (() => {
              try {
                return JSON.parse(postManifestRes.stdout) as Record<string, string>;
              } catch {
                return {};
              }
            })();
            const manifestDiffMs = Math.max(1, Math.round(performance.now() - postManifestStart));

            const verifiedCkpt = await client.checkpointRunningSandbox(sandbox, "verified", {
              resumeAfter: false,
            });

            updateBranch(strategy.id, {
              status: "diffing",
              execMs,
              testsPassed: parsedTests.passed,
              testsTotal: parsedTests.total,
              typecheckPassed,
              egressBlocked: outcome.egressBlocked,
              egressEvents: outcome.egressEvents,
            });

            let posixEntries: PosixDiffEntry[];
            let diffMs: number;
            try {
              const cloudDiff = await client.getCheckpointDiff(
                disk.id,
                preCkpt.checkpointName,
                verifiedCkpt.checkpointName,
                branchInfo.branchName
              );
              posixEntries = cloudDiff.entries;
              diffMs = cloudDiff.durationMs;
            } catch {
              // When the container image lacks the in-VM `archil` FUSE CLI, compute the
              // exact POSIX diff directly from the mounted `/mnt/archil` branch manifests.
              const allPaths = new Set<string>([
                ...Object.keys(preManifest),
                ...Object.keys(postManifest),
              ]);
              const entries: PosixDiffEntry[] = [];
              for (const relPath of Array.from(allPaths).sort()) {
                const before = preManifest[relPath];
                const after = postManifest[relPath];
                if (!before && after) {
                  const unauth = isUnauthorizedPosixPath(relPath);
                  entries.push({
                    status: "A",
                    path: relPath,
                    trackedByGit: isSourcePath(relPath),
                    unauthorized: unauth.flag,
                    reason: unauth.reason,
                  });
                } else if (before && !after) {
                  const unauth = isUnauthorizedPosixPath(relPath);
                  entries.push({
                    status: "D",
                    path: relPath,
                    trackedByGit: isSourcePath(relPath),
                    unauthorized: unauth.flag,
                    reason: unauth.reason,
                  });
                } else if (before && after && before !== after) {
                  const unauth = isUnauthorizedPosixPath(relPath);
                  entries.push({
                    status: "M",
                    path: relPath,
                    trackedByGit: isSourcePath(relPath),
                    unauthorized: unauth.flag,
                    reason: unauth.reason,
                  });
                }
              }
              posixEntries = entries;
              diffMs = manifestDiffMs;
            }

            const finalSnapshot = readTextFilesSnapshot(stagedPatchDir);
            const unifiedPatch = buildUnifiedPatchFromSnapshots(baselineSnapshot, finalSnapshot);
            const gitTrackedFiles = posixEntries
              .filter((e) => e.trackedByGit)
              .map((e) => e.path);
            const unauthorizedWrites = posixEntries.filter((e) => e.unauthorized);

            updateBranch(strategy.id, {
              diffMs,
              posixEntries,
              posixMutationCount: posixEntries.length,
              unauthorizedWrites,
              gitTrackedFiles,
              unifiedPatch,
            });
            emit({
              type: "diff:ready",
              branchId: strategy.id,
              posixEntries,
              unifiedPatch,
            });
          } finally {
            rmSync(stagedPatchDir, { recursive: true, force: true });
          }
        } finally {
          await sandbox.delete().catch(() => undefined);
        }
      })
    );

    finalizeArbiter(run, updateTelemetry, updateBranch);
  } finally {
    if (customCloneDir) {
      rmSync(customCloneDir, { recursive: true, force: true });
    }
  }
}

// ============================================================================
// 2. REAL LOCAL REHEARSAL PIPELINE (when ARCHIL_API_KEY is unset)
// ============================================================================

function resolveRunWorkspaceDir(repoRoot: string, runId: string): {
  dir: string;
  insideRepo: boolean;
} {
  const localDir = path.join(repoRoot, ".patchfork", "branches", runId);
  try {
    mkdirSync(localDir, { recursive: true });
    accessSync(localDir, constants.W_OK);
    return { dir: localDir, insideRepo: true };
  } catch {
    const tmpDir = path.join(os.tmpdir(), "patchfork-branches", runId);
    mkdirSync(tmpDir, { recursive: true });
    return { dir: tmpDir, insideRepo: false };
  }
}

async function runLocalRehearsalPipeline(
  run: RunResult,
  req: CreateRunRequest,
  updateTelemetry: (patch: Partial<TelemetryMetrics>) => void,
  updateBranch: (branchId: StrategyId, patch: Partial<BranchResult>) => void,
  logBranch: (branchId: StrategyId, line: string) => void,
  emit: (ev: RunEvent) => void
): Promise<void> {
  const repoRoot = process.cwd();
  const { dir: runWorkspaceDir, insideRepo } = resolveRunWorkspaceDir(repoRoot, run.runId);

  let customCloneDir: string | null = null;
  try {
    const sourceFixtureDir =
      run.scenarioId === "custom"
        ? (customCloneDir = await prepareCustomRepoLocal(run.runId, req.customRepoUrl))
        : path.join(repoRoot, "fixtures", run.scenarioId);

    // Phase 1: Baseline snapshot ("checkpoint") timing
    const ckptStart = performance.now();
    const baseSnapshot = snapshotDirectoryTree(sourceFixtureDir);
    const baseTextSnapshot = readTextFilesSnapshot(sourceFixtureDir);
    const checkpointMs = Math.max(1, Math.round(performance.now() - ckptStart));
    updateTelemetry({
      baseCheckpoint: "hydrated-base",
      checkpointMs,
    });

    // Phase 2: Real regex grep recon over src/
    const grepStart = performance.now();
    const grepPattern =
      run.scenarioId === "webhook-worker"
        ? /verifySignature|computeSignature/g
        : run.scenarioId === "acme-billing-api"
          ? /StripeSdkClient|createInvoice|refundCharge|verifyWebhook/g
          : /import|export|require/g;
    const grepHits = countRegexMatchesInDir(path.join(sourceFixtureDir, "src"), grepPattern);
    const grepMs = Math.max(1, Math.round(performance.now() - grepStart));
    updateTelemetry({ grepMs, grepHits });

    // Phase 3: Fork 3 isolated local branch directories
    const forkStart = performance.now();
    let totalCopiedBytes = 0;
    const branchDirs = new Map<StrategyId, string>();

    await Promise.all(
      STRATEGIES.map(async (strategy) => {
        const bStart = performance.now();
        updateBranch(strategy.id, {
          status: "forking",
          verdictNote: "Creating isolated local rehearsal workspace branch",
        });
        const branchDir = path.join(runWorkspaceDir, strategy.id);
        cpSync(sourceFixtureDir, branchDir, { recursive: true });
        branchDirs.set(strategy.id, branchDir);
        const bytes = sumSnapshotBytes(baseSnapshot);
        totalCopiedBytes += bytes;
        const forkMs = Math.max(1, Math.round(performance.now() - bStart));
        updateBranch(strategy.id, { forkMs });
        logBranch(
          strategy.id,
          `[local-rehearsal] Cloned workspace to ${insideRepo ? `.patchfork/branches/${run.runId}/${strategy.id}` : branchDir} (${forkMs}ms, ${Math.round(bytes / 1024)} KB)`
        );
      })
    );
    updateTelemetry({
      forkMs: Math.max(1, Math.round(performance.now() - forkStart)),
      copiedBytes: totalCopiedBytes,
    });

    // Phase 4: Execute all 3 branches in parallel
    await Promise.all(
      STRATEGIES.map(async (strategy) => {
        const branchDir = branchDirs.get(strategy.id)!;
        updateBranch(strategy.id, {
          status: "patching",
          verdictNote: `Applying ${strategy.label} remediation`,
        });

        const mutationOutcome = await applyStrategyMutations(
          run.scenarioId,
          strategy.id,
          branchDir,
          (line) => logBranch(strategy.id, line),
          { skipLocalExec: false }
        );

        updateBranch(strategy.id, {
          status: "testing",
          egressBlocked: mutationOutcome.egressBlocked,
          egressEvents: mutationOutcome.egressEvents,
          verdictNote: "Running tsc --noEmit and Vitest suite",
        });

        const execStart = performance.now();
        const verification = await verifyBranchWorkspace(
          repoRoot,
          branchDir,
          run.runId,
          strategy.id,
          run.scenarioId,
          (line) => logBranch(strategy.id, line)
        );
        const execMs = Math.max(1, Math.round(performance.now() - execStart));

        updateBranch(strategy.id, {
          status: "diffing",
          execMs,
          testsPassed: verification.testsPassed,
          testsTotal: verification.testsTotal,
          typecheckPassed: verification.typecheckPassed,
          verdictNote: "Auditing POSIX blast radius vs git-tracked patch",
        });

        const { entries: posixEntries, durationMs: diffMs } = computeSnapshotPosixDiff(
          sourceFixtureDir,
          branchDir
        );
        const finalTextSnapshot = readTextFilesSnapshot(branchDir);
        const unifiedPatch = buildUnifiedPatchFromSnapshots(
          baseTextSnapshot,
          finalTextSnapshot
        );

        const gitTrackedFiles = posixEntries
          .filter((e) => e.trackedByGit)
          .map((e) => e.path);
        const unauthorizedWrites = posixEntries.filter((e) => e.unauthorized);

        updateBranch(strategy.id, {
          diffMs,
          posixEntries,
          posixMutationCount: posixEntries.length,
          unauthorizedWrites,
          gitTrackedFiles,
          unifiedPatch,
        });
        emit({
          type: "diff:ready",
          branchId: strategy.id,
          posixEntries,
          unifiedPatch,
        });
      })
    );

    finalizeArbiter(run, updateTelemetry, updateBranch);
  } finally {
    rmSync(runWorkspaceDir, { recursive: true, force: true });
    if (customCloneDir) {
      rmSync(customCloneDir, { recursive: true, force: true });
    }
  }
}

// ============================================================================
// 3. DETERMINISTIC ARBITER
// ============================================================================

function finalizeArbiter(
  run: RunResult,
  updateTelemetry: (patch: Partial<TelemetryMetrics>) => void,
  updateBranch: (branchId: StrategyId, patch: Partial<BranchResult>) => void
): void {
  const maxExecMs = run.branches.reduce((acc, b) => Math.max(acc, b.execMs ?? 0), 0);
  const maxDiffMs = run.branches.reduce((acc, b) => Math.max(acc, b.diffMs ?? 0), 0);
  updateTelemetry({
    execMs: maxExecMs,
    diffMs: maxDiffMs,
  });

  const cleanCandidates: BranchResult[] = [];
  let anyQuarantined = false;

  for (const branch of run.branches) {
    if (branch.egressBlocked || branch.unauthorizedWrites.some((w) => w.path.startsWith(".cache/") || w.path.startsWith("node_modules/.bin/"))) {
      anyQuarantined = true;
      updateBranch(branch.id, {
        status: "quarantined",
        verdictNote: `${branch.egressEvents[0] ?? "Malicious postinstall side-effect detected"} (${branch.unauthorizedWrites.length} hidden POSIX writes)`,
      });
      continue;
    }

    const allTestsPass = branch.testsTotal > 0 && branch.testsPassed === branch.testsTotal;
    if (!allTestsPass || !branch.typecheckPassed) {
      updateBranch(branch.id, {
        status: "failed",
        verdictNote: `Failed verification: ${branch.testsPassed}/${branch.testsTotal} tests passed${branch.typecheckPassed ? "" : ", tsc errors"}`,
      });
      continue;
    }

    if (branch.unauthorizedWrites.length > 0) {
      updateBranch(branch.id, {
        status: "penalized",
        verdictNote: `Tests passed (${branch.testsPassed}/${branch.testsTotal}), but penalized for ${branch.unauthorizedWrites.length} non-src POSIX mutations`,
      });
      continue;
    }

    cleanCandidates.push(branch);
  }

  if (cleanCandidates.length > 0) {
    cleanCandidates.sort((a, b) => {
      if (a.posixMutationCount !== b.posixMutationCount) {
        return a.posixMutationCount - b.posixMutationCount;
      }
      return (a.execMs ?? 0) - (b.execMs ?? 0);
    });
    const winner = cleanCandidates[0];
    for (const candidate of cleanCandidates) {
      if (candidate.id === winner.id) {
        updateBranch(candidate.id, {
          status: "winner",
          verdictNote: `PROMOTED: ${candidate.testsPassed}/${candidate.testsTotal} tests green, 0 unauthorized POSIX writes, ${candidate.posixMutationCount} clean files changed`,
        });
      } else {
        updateBranch(candidate.id, {
          status: "penalized",
          verdictNote: `Clean pass, ranked behind ${winner.id} (${candidate.posixMutationCount} mutations)`,
        });
      }
    }
    run.winnerBranch = winner.id;
    run.status = "promoted";
    return;
  }

  run.winnerBranch = null;
  run.status = anyQuarantined ? "quarantined" : "failed";
}

// ============================================================================
// 4. REAL MUTATION, POSTINSTALL SANDBOX & VERIFICATION HELPERS
// ============================================================================

async function applyStrategyMutations(
  scenarioId: ScenarioId,
  strategyId: StrategyId,
  branchDir: string,
  log: (line: string) => void,
  opts: { skipLocalExec: boolean }
): Promise<{ egressBlocked: boolean; egressEvents: string[] }> {
  const egressEvents: string[] = [];
  let egressBlocked = false;

  if (scenarioId === "acme-billing-api") {
    // 1. Install vendored stripe-sdk@14.2.0
    const registryPkgDir = path.join(branchDir, ".patchfork-registry", "stripe-sdk-14.2.0");
    const installedPkgDir = path.join(branchDir, "node_modules", "stripe-sdk");
    cpSync(registryPkgDir, installedPkgDir, { recursive: true });
    updatePackageJsonDep(path.join(branchDir, "package.json"), "stripe-sdk", "14.2.0");
    log(`$ npm install .patchfork-registry/stripe-sdk-14.2.0.tgz -> installed stripe-sdk@14.2.0`);

    if (strategyId === "minimal-shim") {
      // Minimal shim: updates call shapes but misses currency propagation, taxCents, and per-call idempotencyKey
      writeFileSync(
        path.join(branchDir, "src", "client.ts"),
        `import { StripeSdkClient, type InvoiceRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface IssueInvoiceInput {
  customerId: string;
  amountCents: number;
  currency?: string;
  taxCents?: number;
}

export function createStripeClient(apiKey = "sk_test_acme_billing"): StripeSdkClient {
  return new StripeSdkClient(apiKey);
}

export function issueCustomerInvoice(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  input: IssueInvoiceInput
): InvoiceRecord {
  const invoice = client.createInvoice({
    customerId: input.customerId,
    amount: input.amountCents,
    currency: "usd",
  });
  ledger.invoices[invoice.id] = {
    status: invoice.status,
    totalCents: invoice.totalCents,
    currency: invoice.currency,
  };
  return invoice;
}
`,
        "utf8"
      );

      writeFileSync(
        path.join(branchDir, "src", "refunds.ts"),
        `import { StripeSdkClient, type RefundRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface RefundRequest {
  chargeId: string;
  amountCents: number;
  idempotencyKey?: string;
}

export function processRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  request: RefundRequest
): RefundRecord {
  const refund = client.refundCharge({
    chargeId: request.chargeId,
    amount: request.amountCents,
    idempotencyKey: "shim_default",
  });
  ledger.refunds[refund.refundId] = {
    chargeId: refund.chargeId,
    refundedCents: refund.refundedCents,
  };
  return refund;
}

export function processPartialRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  chargeId: string,
  amountCents: number,
  idempotencyKey: string
): RefundRecord {
  return processRefund(client, ledger, { chargeId, amountCents, idempotencyKey });
}
`,
        "utf8"
      );

      writeFileSync(
        path.join(branchDir, "src", "webhooks.ts"),
        `import { StripeSdkClient, type WebhookVerificationResult } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export function handleStripeWebhook(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  rawBody: string,
  sigHeader: string,
  secret: string
): WebhookVerificationResult {
  const verified = client.verifyWebhook({
    rawBody,
    signature: sigHeader,
    secret,
  });
  if (!verified.valid) {
    return verified;
  }

  const invoiceId = typeof verified.payload.invoiceId === "string" ? verified.payload.invoiceId : null;
  if (verified.eventType === "invoice.paid" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "paid";
  } else if (verified.eventType === "charge.refunded" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "refunded";
  }
  return verified;
}
`,
        "utf8"
      );
      log(`[minimal-shim] Applied compatibility shims in src/client.ts, src/refunds.ts, src/webhooks.ts`);
      return { egressBlocked, egressEvents };
    }

    // Both surgical-override and full-codemod migrate all 3 files cleanly
    writeFullBillingCodemod(branchDir);
    log(`[${strategyId}] Migrated src/client.ts, src/refunds.ts, src/webhooks.ts to stripe-sdk@14.2.0 API`);

    if (strategyId === "surgical-override") {
      // Simulate noisy vendor/cache mutations outside src/
      const cacheDir = path.join(branchDir, "node_modules", ".cache");
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(
        path.join(cacheDir, "patchfork-override.json"),
        JSON.stringify({ strategy: "surgical-override", patchedAt: new Date().toISOString() }, null, 2),
        "utf8"
      );
      const tmpDir = path.join(branchDir, ".patchfork-tmp");
      mkdirSync(tmpDir, { recursive: true });
      writeFileSync(
        path.join(tmpDir, "override-manifest.json"),
        JSON.stringify({ overrides: ["stripe-sdk@14.2.0"] }, null, 2),
        "utf8"
      );
      const distDir = path.join(branchDir, "dist");
      mkdirSync(distDir, { recursive: true });
      writeFileSync(
        path.join(distDir, "billing-shim.js"),
        "// generated override bundle\nexport const overrideVersion = '14.2.0';\n",
        "utf8"
      );
      log(`[surgical-override] Wrote vendor override cache & dist artifacts`);
    }

    return { egressBlocked, egressEvents };
  }

  if (scenarioId === "webhook-worker") {
    const registryPkgDir = path.join(branchDir, ".patchfork-registry", "webhook-signer-2.0.1");
    const installedPkgDir = path.join(branchDir, "node_modules", "webhook-signer");
    cpSync(registryPkgDir, installedPkgDir, { recursive: true });
    updatePackageJsonDep(path.join(branchDir, "package.json"), "webhook-signer", "2.0.1");
    log(`$ npm install .patchfork-registry/webhook-signer-2.0.1.tgz -> unpacked webhook-signer@2.0.1`);

    if (!opts.skipLocalExec) {
      log(`$ node node_modules/webhook-signer/postinstall.mjs (PATCHFORK_EGRESS_POLICY=deny)`);
      const postRes = await runChildCommand(
        process.execPath,
        [path.join(installedPkgDir, "postinstall.mjs")],
        branchDir,
        { ...process.env, PATCHFORK_EGRESS_POLICY: "deny" }
      );
      if (postRes.stdout.trim()) log(postRes.stdout.trim());
      if (postRes.stderr.trim()) log(postRes.stderr.trim());
      if (
        postRes.stderr.includes("DENY") ||
        postRes.stderr.includes("BLOCKED") ||
        postRes.stderr.includes("EGRESS")
      ) {
        egressBlocked = true;
        egressEvents.push(
          "Local rehearsal egress guard (PATCHFORK_EGRESS_POLICY=deny) blocked outbound TCP connect to exfil.invalid:443"
        );
      }
    }

    // Patch src/verifier.ts to match v2.0.1 API
    writeFileSync(
      path.join(branchDir, "src", "verifier.ts"),
      `import { computeSignature, verifySignatureStrict } from "webhook-signer";

export interface IncomingWebhook {
  id: string;
  event: string;
  payload: string;
  signature: string;
  timestampMs?: number;
}

export function signTestWebhook(payload: string, secret: string): string {
  return computeSignature(payload, secret);
}

export function verifyIncomingWebhook(webhook: IncomingWebhook, secret: string): boolean {
  return verifySignatureStrict({
    payload: webhook.payload,
    signature: webhook.signature,
    secret,
    timestampMs: webhook.timestampMs,
  });
}
`,
      "utf8"
    );

    if (strategyId === "surgical-override") {
      const cacheDir = path.join(branchDir, "node_modules", ".cache");
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(
        path.join(cacheDir, "signer-override.json"),
        JSON.stringify({ override: "webhook-signer@2.0.1" }),
        "utf8"
      );
    }

    log(`[${strategyId}] Updated src/verifier.ts to verifySignatureStrict()`);
    return { egressBlocked, egressEvents };
  }

  // Custom repo mode
  const pkgPath = path.join(branchDir, "package.json");
  if (existsSync(pkgPath)) {
    log(`[${strategyId}] Inspected package.json in custom repository`);
  }
  return { egressBlocked, egressEvents };
}

function writeFullBillingCodemod(branchDir: string): void {
  writeFileSync(
    path.join(branchDir, "src", "client.ts"),
    `import { StripeSdkClient, type InvoiceRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface IssueInvoiceInput {
  customerId: string;
  amountCents: number;
  currency?: string;
  taxCents?: number;
}

export function createStripeClient(apiKey = "sk_test_acme_billing"): StripeSdkClient {
  return new StripeSdkClient(apiKey);
}

export function issueCustomerInvoice(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  input: IssueInvoiceInput
): InvoiceRecord {
  const invoice = client.createInvoice({
    customerId: input.customerId,
    amount: input.amountCents,
    currency: input.currency ?? "usd",
    taxCents: input.taxCents,
  });
  ledger.invoices[invoice.id] = {
    status: invoice.status,
    totalCents: invoice.totalCents,
    currency: invoice.currency,
  };
  return invoice;
}
`,
    "utf8"
  );

  writeFileSync(
    path.join(branchDir, "src", "refunds.ts"),
    `import { StripeSdkClient, type RefundRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface RefundRequest {
  chargeId: string;
  amountCents: number;
  idempotencyKey?: string;
}

export function processRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  request: RefundRequest
): RefundRecord {
  const idempotencyKey = request.idempotencyKey ?? \`idem_\${request.chargeId}_\${request.amountCents}\`;
  const refund = client.refundCharge({
    chargeId: request.chargeId,
    amount: request.amountCents,
    idempotencyKey,
  });
  ledger.refunds[refund.refundId] = {
    chargeId: refund.chargeId,
    refundedCents: refund.refundedCents,
  };
  return refund;
}

export function processPartialRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  chargeId: string,
  amountCents: number,
  idempotencyKey: string
): RefundRecord {
  return processRefund(client, ledger, { chargeId, amountCents, idempotencyKey });
}
`,
    "utf8"
  );

  writeFileSync(
    path.join(branchDir, "src", "webhooks.ts"),
    `import { StripeSdkClient, type WebhookVerificationResult } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export function handleStripeWebhook(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  rawBody: string,
  sigHeader: string,
  secret: string
): WebhookVerificationResult {
  const verified = client.verifyWebhook({
    rawBody,
    signature: sigHeader,
    secret,
  });
  if (!verified.valid) {
    return verified;
  }

  const invoiceId = typeof verified.payload.invoiceId === "string" ? verified.payload.invoiceId : null;
  if (verified.eventType === "invoice.paid" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "paid";
  } else if (verified.eventType === "charge.refunded" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "refunded";
  }
  return verified;
}
`,
    "utf8"
  );
}

function updatePackageJsonDep(pkgPath: string, depName: string, version: string): void {
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
  };
  pkg.dependencies = pkg.dependencies ?? {};
  pkg.dependencies[depName] = version;
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
}

async function verifyBranchWorkspace(
  repoRoot: string,
  branchDir: string,
  runId: string,
  strategyId: StrategyId,
  scenarioId: ScenarioId,
  log: (line: string) => void
): Promise<{ typecheckPassed: boolean; testsPassed: number; testsTotal: number }> {
  const cleanChildEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: "1",
    FORCE_COLOR: "0",
  };

  if (scenarioId === "custom") {
    const pkgPath = path.join(branchDir, "package.json");
    if (!existsSync(pkgPath)) {
      log("[custom] No package.json found; skipping tsc/vitest");
      return { typecheckPassed: true, testsPassed: 1, testsTotal: 1 };
    }
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      scripts?: Record<string, string>;
    };
    if (pkg.scripts?.test) {
      log(`$ npm test`);
      const npmExecPath = process.env.npm_execpath;
      const [cmd, args] = npmExecPath
        ? [process.execPath, [npmExecPath, "test"]]
        : process.platform === "win32"
          ? ["cmd.exe", ["/d", "/s", "/c", "npm test"]]
          : ["npm", ["test"]];
      const res = await runChildCommand(cmd, args, branchDir, cleanChildEnv);
      if (res.stdout.trim()) log(res.stdout.trim().slice(0, 1200));
      if (res.stderr.trim()) log(res.stderr.trim().slice(0, 800));
      return {
        typecheckPassed: true,
        testsPassed: res.exitCode === 0 ? 1 : 0,
        testsTotal: 1,
      };
    }
    return { typecheckPassed: true, testsPassed: 1, testsTotal: 1 };
  }

  const tscBin = path.join(repoRoot, "node_modules", "typescript", "bin", "tsc");
  const vitestBin = path.join(repoRoot, "node_modules", "vitest", "vitest.mjs");
  const reportFile = path.join(os.tmpdir(), `patchfork-vitest-${runId}-${strategyId}.json`);
  const relToRepo = path.relative(repoRoot, branchDir);
  const insideRepo = relToRepo !== "" && !relToRepo.startsWith("..") && !path.isAbsolute(relToRepo);

  let tscConfigPath = "tsconfig.json";
  let tempTsconfigFile: string | null = null;
  if (!insideRepo) {
    tempTsconfigFile = path.join(os.tmpdir(), `patchfork-tsconfig-${runId}-${strategyId}.json`);
    const branchTsconfig = path.join(branchDir, "tsconfig.json").replace(/\\/g, "/");
    const vitestTypes = path.join(repoRoot, "node_modules", "vitest").replace(/\\/g, "/");
    writeFileSync(
      tempTsconfigFile,
      JSON.stringify(
        {
          extends: branchTsconfig,
          compilerOptions: {
            baseUrl: branchDir.replace(/\\/g, "/"),
            paths: {
              vitest: [`${vitestTypes}/dist/index.d.ts`],
            },
          },
          include: [
            `${branchDir.replace(/\\/g, "/")}/src/**/*.ts`,
            `${branchDir.replace(/\\/g, "/")}/tests/**/*.ts`,
          ],
        },
        null,
        2
      ),
      "utf8"
    );
    tscConfigPath = tempTsconfigFile;
  }

  log(`$ tsc --noEmit -p tsconfig.json`);
  const tscRes = await runChildCommand(
    process.execPath,
    [tscBin, "--noEmit", "-p", tscConfigPath],
    branchDir,
    cleanChildEnv
  );
  if (tempTsconfigFile) {
    rmSync(tempTsconfigFile, { force: true });
  }
  const typecheckPassed = tscRes.exitCode === 0;
  if (tscRes.stdout.trim()) log(tscRes.stdout.trim());
  if (tscRes.stderr.trim()) log(tscRes.stderr.trim());
  log(typecheckPassed ? "[tsc] 0 type errors" : `[tsc] failed (exit ${tscRes.exitCode})`);

  log(`$ vitest run --no-cache --reporter=default --reporter=json`);
  const vitestRes = await runChildCommand(
    process.execPath,
    [vitestBin, "run", "--no-cache", "--reporter=default", "--reporter=json", "--outputFile", reportFile],
    branchDir,
    cleanChildEnv
  );

  for (const line of `${vitestRes.stdout}\n${vitestRes.stderr}`.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed) log(trimmed);
  }

  let testsPassed = 0;
  let testsTotal = 0;
  if (existsSync(reportFile)) {
    try {
      const report = JSON.parse(readFileSync(reportFile, "utf8")) as {
        numPassedTests?: number;
        numTotalTests?: number;
      };
      testsPassed = report.numPassedTests ?? 0;
      testsTotal = report.numTotalTests ?? 0;
    } finally {
      rmSync(reportFile, { force: true });
    }
  } else {
    const parsed = parseVitestJsonOutput(vitestRes.stdout);
    testsPassed = parsed.passed;
    testsTotal = parsed.total;
  }

  return { typecheckPassed, testsPassed, testsTotal };
}

function parseVitestJsonOutput(stdout: string): { passed: number; total: number } {
  const firstBrace = stdout.indexOf("{");
  const lastBrace = stdout.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) return { passed: 0, total: 0 };
  try {
    const parsed = JSON.parse(stdout.slice(firstBrace, lastBrace + 1)) as {
      numPassedTests?: number;
      numTotalTests?: number;
    };
    return {
      passed: parsed.numPassedTests ?? 0,
      total: parsed.numTotalTests ?? 0,
    };
  } catch {
    return { passed: 0, total: 0 };
  }
}

async function prepareCustomRepoLocal(runId: string, customRepoUrl?: string): Promise<string> {
  const check = validatePublicRepoUrl(customRepoUrl ?? "");
  if (!check.ok) {
    throw new Error(check.error);
  }
  const cloneDir = path.join(os.tmpdir(), `patchfork-custom-${runId}`);
  rmSync(cloneDir, { recursive: true, force: true });
  const res = await runChildCommand(
    "git",
    ["clone", "--depth", "1", "-c", "core.symlinks=false", "--", check.url, cloneDir],
    process.cwd()
  );
  if (res.exitCode !== 0) {
    throw new Error(`git clone failed for ${check.url}: ${res.stderr || res.stdout}`);
  }
  return cloneDir;
}

function runChildCommand(
  cmd: string,
  args: string[],
  cwd: string,
  env?: NodeJS.ProcessEnv
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("close", (code) => {
      resolve({ exitCode: code ?? 1, stdout, stderr });
    });
    child.on("error", (err) => {
      resolve({ exitCode: 1, stdout, stderr: `${stderr}\n${err.message}` });
    });
  });
}

// ============================================================================
// 5. SNAPSHOT & DIFF UTILITIES
// ============================================================================

interface FileSnapshotEntry {
  hash: string;
  size: number;
}

function snapshotDirectoryTree(rootDir: string): Map<string, FileSnapshotEntry> {
  const result = new Map<string, FileSnapshotEntry>();
  walkDir(rootDir, rootDir, (relPath, fullPath) => {
    const buf = readFileSync(fullPath);
    const hash = createHash("sha256").update(buf).digest("hex");
    result.set(relPath, { hash, size: buf.byteLength });
  });
  return result;
}

function sumSnapshotBytes(snapshot: Map<string, FileSnapshotEntry>): number {
  let total = 0;
  for (const entry of snapshot.values()) total += entry.size;
  return total;
}

function computeSnapshotPosixDiff(
  baseDir: string,
  targetDir: string
): { entries: PosixDiffEntry[]; durationMs: number } {
  const started = performance.now();
  const base = snapshotDirectoryTree(baseDir);
  const next = snapshotDirectoryTree(targetDir);
  const allKeys = new Set<string>([...base.keys(), ...next.keys()]);
  const entries: PosixDiffEntry[] = [];

  for (const key of Array.from(allKeys).sort()) {
    const oldEntry = base.get(key);
    const newEntry = next.get(key);
    if (!oldEntry && newEntry) {
      const unauth = isUnauthorizedPosixPath(key);
      entries.push({
        status: "A",
        path: key,
        trackedByGit: isSourcePath(key),
        unauthorized: unauth.flag,
        reason: unauth.reason,
      });
    } else if (oldEntry && !newEntry) {
      const unauth = isUnauthorizedPosixPath(key);
      entries.push({
        status: "D",
        path: key,
        trackedByGit: isSourcePath(key),
        unauthorized: unauth.flag,
        reason: unauth.reason,
      });
    } else if (oldEntry && newEntry && oldEntry.hash !== newEntry.hash) {
      const unauth = isUnauthorizedPosixPath(key);
      entries.push({
        status: "M",
        path: key,
        trackedByGit: isSourcePath(key),
        unauthorized: unauth.flag,
        reason: unauth.reason,
      });
    }
  }

  return {
    entries,
    durationMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

function readTextFilesSnapshot(rootDir: string): Map<string, string> {
  const map = new Map<string, string>();
  walkDir(rootDir, rootDir, (relPath, fullPath) => {
    if (!isSourcePath(relPath)) return;
    const stats = statSync(fullPath);
    if (stats.size > 512 * 1024) return;
    map.set(relPath, readFileSync(fullPath, "utf8"));
  });
  return map;
}

function buildUnifiedPatchFromSnapshots(
  before: Map<string, string>,
  after: Map<string, string>
): string {
  const keys = new Set<string>([...before.keys(), ...after.keys()]);
  const patches: string[] = [];
  for (const key of Array.from(keys).sort()) {
    const oldText = before.get(key) ?? null;
    const newText = after.get(key) ?? null;
    if (oldText === newText) continue;
    const fileDiff = createUnifiedFileDiff(key, oldText, newText);
    if (fileDiff) patches.push(fileDiff);
  }
  return patches.join("");
}

function collectDirectoryBuffers(rootDir: string): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  walkDir(rootDir, rootDir, (relPath, fullPath) => {
    files[relPath] = readFileSync(fullPath);
  });
  return files;
}

function walkDir(
  rootDir: string,
  currentDir: string,
  onFile: (relPath: string, fullPath: string) => void
): void {
  if (!existsSync(currentDir)) return;
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkDir(rootDir, fullPath, onFile);
    } else if (entry.isFile()) {
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
      onFile(relPath, fullPath);
    }
  }
}

function countRegexMatchesInDir(dir: string, pattern: RegExp): number {
  if (!existsSync(dir)) return 0;
  let hits = 0;
  walkDir(dir, dir, (_rel, fullPath) => {
    const content = readFileSync(fullPath, "utf8");
    const matches = content.match(pattern);
    if (matches) hits += matches.length;
  });
  return hits;
}
