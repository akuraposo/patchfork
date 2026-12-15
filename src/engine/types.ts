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

export interface ScenarioDefinition {
  id: ScenarioId;
  title: string;
  subtitle: string;
  badge: string;
  defaultTargetPackage: string;
  description: string;
  testCommand: string;
  egressMode: "standard" | "quarantine-deny";
}

export interface HealthResponse {
  ok: boolean;
  mode: ExecutionMode;
  archilRegion: string;
  hasArchilKey: boolean;
  hasGeminiKey: boolean;
  sdkVersions: {
    disk: string;
    aiSdk: string;
  };
}

export interface CreateRunRequest {
  scenarioId: ScenarioId;
  customRepoUrl?: string;
  targetPackage?: string;
}

export interface RunSummary {
  runId: string;
  scenarioId: ScenarioId;
  scenarioTitle: string;
  targetPackage: string;
  mode: ExecutionMode;
  createdAt: string;
  completedAt: string | null;
  status: RunResult["status"];
  winnerBranch: StrategyId | null;
  diskId: string;
  checkpointMs: number | null;
  grepMs: number | null;
  forkMs: number | null;
  execMs: number | null;
  diffMs: number | null;
  testsSummary: string;
  posixMutationCount: number;
  unauthorizedWriteCount: number;
  cliCommand: string;
}

export type RunEvent =
  | { type: "run:init"; run: RunResult }
  | { type: "telemetry:update"; telemetry: Partial<TelemetryMetrics> }
  | { type: "branch:update"; branchId: StrategyId; patch: Partial<BranchResult> }
  | { type: "branch:log"; branchId: StrategyId; line: string }
  | {
      type: "diff:ready";
      branchId: StrategyId;
      posixEntries: PosixDiffEntry[];
      unifiedPatch: string;
    }
  | { type: "run:complete"; run: RunResult }
  | { type: "run:error"; message: string };
