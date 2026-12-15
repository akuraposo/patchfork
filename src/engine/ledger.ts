import { existsSync, mkdirSync, appendFileSync, readFileSync, accessSync, constants } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import type { RunResult, RunSummary } from "./types";

const LEDGER_DIR_NAME = ".patchfork";
const SQLITE_FILE_NAME = "runs.sqlite";
const JSONL_FALLBACK_NAME = "runs.jsonl";

interface SqliteStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Record<string, unknown>[];
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

type DatabaseSyncConstructor = new (filename: string) => SqliteDatabase;

function resolveWritableLedgerDir(cwd: string): string {
  const localDir = path.join(cwd, LEDGER_DIR_NAME);
  try {
    mkdirSync(localDir, { recursive: true });
    accessSync(localDir, constants.W_OK);
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), "patchfork-state");
    mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

function getLedgerPaths(cwd = process.cwd(), createIfMissing = false): {
  dir: string;
  sqlitePath: string;
  jsonlPath: string;
  displayPath: string;
} {
  const localDir = path.join(cwd, LEDGER_DIR_NAME);
  const tmpDir = path.join(os.tmpdir(), "patchfork-state");
  let dir = localDir;

  if (createIfMissing) {
    dir = resolveWritableLedgerDir(cwd);
  } else if (!existsSync(path.join(localDir, SQLITE_FILE_NAME)) && !existsSync(path.join(localDir, JSONL_FALLBACK_NAME))) {
    if (existsSync(path.join(tmpDir, SQLITE_FILE_NAME)) || existsSync(path.join(tmpDir, JSONL_FALLBACK_NAME))) {
      dir = tmpDir;
    }
  }

  const sqlitePath = path.join(dir, SQLITE_FILE_NAME);
  const jsonlPath = path.join(dir, JSONL_FALLBACK_NAME);
  return {
    dir,
    sqlitePath,
    jsonlPath,
    displayPath: `${LEDGER_DIR_NAME}/${SQLITE_FILE_NAME}`,
  };
}

function tryLoadDatabaseSync(): DatabaseSyncConstructor | null {
  try {
    const req = createRequire(import.meta.url);
    const mod = req("node:sqlite") as { DatabaseSync?: DatabaseSyncConstructor };
    return mod.DatabaseSync ?? null;
  } catch {
    return null;
  }
}

function initSchema(db: SqliteDatabase): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS runs (
      run_id TEXT PRIMARY KEY,
      scenario_id TEXT NOT NULL,
      scenario_title TEXT NOT NULL,
      target_package TEXT NOT NULL,
      mode TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      status TEXT NOT NULL,
      winner_branch TEXT,
      disk_id TEXT NOT NULL,
      checkpoint_ms INTEGER,
      grep_ms INTEGER,
      fork_ms INTEGER,
      exec_ms INTEGER,
      diff_ms INTEGER,
      tests_summary TEXT NOT NULL,
      posix_mutation_count INTEGER NOT NULL,
      unauthorized_write_count INTEGER NOT NULL,
      cli_command TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
}

export function summarizeRun(run: RunResult): RunSummary {
  const winner = run.winnerBranch
    ? run.branches.find((b) => b.id === run.winnerBranch)
    : run.branches[0];
  const testsSummary = winner
    ? `${winner.testsPassed}/${winner.testsTotal}`
    : "0/0";
  const posixMutationCount = run.branches.reduce(
    (max, b) => Math.max(max, b.posixMutationCount),
    0
  );
  const unauthorizedWriteCount = run.branches.reduce(
    (sum, b) => sum + b.unauthorizedWrites.length,
    0
  );

  return {
    runId: run.runId,
    scenarioId: run.scenarioId,
    scenarioTitle: run.scenarioTitle,
    targetPackage: run.targetPackage,
    mode: run.mode,
    createdAt: run.createdAt,
    completedAt: run.completedAt,
    status: run.status,
    winnerBranch: run.winnerBranch,
    diskId: run.telemetry.diskId,
    checkpointMs: run.telemetry.checkpointMs,
    grepMs: run.telemetry.grepMs,
    forkMs: run.telemetry.forkMs,
    execMs: run.telemetry.execMs,
    diffMs: run.telemetry.diffMs,
    testsSummary,
    posixMutationCount,
    unauthorizedWriteCount,
    cliCommand: run.cliCommand,
  };
}

export function saveRunToLedger(run: RunResult, cwd = process.cwd()): string {
  const { sqlitePath, jsonlPath, displayPath } = getLedgerPaths(cwd, true);

  const summary = summarizeRun(run);
  const DatabaseSync = tryLoadDatabaseSync();
  if (DatabaseSync) {
    const db = new DatabaseSync(sqlitePath);
    try {
      initSchema(db);
      const stmt = db.prepare(`
        INSERT INTO runs (
          run_id, scenario_id, scenario_title, target_package, mode,
          created_at, completed_at, status, winner_branch, disk_id,
          checkpoint_ms, grep_ms, fork_ms, exec_ms, diff_ms,
          tests_summary, posix_mutation_count, unauthorized_write_count,
          cli_command, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(run_id) DO UPDATE SET
          completed_at = excluded.completed_at,
          status = excluded.status,
          winner_branch = excluded.winner_branch,
          disk_id = excluded.disk_id,
          checkpoint_ms = excluded.checkpoint_ms,
          grep_ms = excluded.grep_ms,
          fork_ms = excluded.fork_ms,
          exec_ms = excluded.exec_ms,
          diff_ms = excluded.diff_ms,
          tests_summary = excluded.tests_summary,
          posix_mutation_count = excluded.posix_mutation_count,
          unauthorized_write_count = excluded.unauthorized_write_count,
          cli_command = excluded.cli_command,
          payload_json = excluded.payload_json
      `);
      stmt.run(
        summary.runId,
        summary.scenarioId,
        summary.scenarioTitle,
        summary.targetPackage,
        summary.mode,
        summary.createdAt,
        summary.completedAt,
        summary.status,
        summary.winnerBranch,
        summary.diskId,
        summary.checkpointMs,
        summary.grepMs,
        summary.forkMs,
        summary.execMs,
        summary.diffMs,
        summary.testsSummary,
        summary.posixMutationCount,
        summary.unauthorizedWriteCount,
        summary.cliCommand,
        JSON.stringify(run)
      );
      return displayPath;
    } finally {
      db.close();
    }
  }

  // Fallback to JSONL if node:sqlite is unavailable in the runtime
  appendFileSync(jsonlPath, `${JSON.stringify(run)}\n`, "utf8");
  return `${LEDGER_DIR_NAME}/${JSONL_FALLBACK_NAME}`;
}

export function listRunsFromLedger(cwd = process.cwd(), limit = 50): RunSummary[] {
  const { sqlitePath, jsonlPath } = getLedgerPaths(cwd);
  const DatabaseSync = tryLoadDatabaseSync();

  if (DatabaseSync && existsSync(sqlitePath)) {
    const db = new DatabaseSync(sqlitePath);
    try {
      initSchema(db);
      const rows = db
        .prepare(
          `SELECT run_id, scenario_id, scenario_title, target_package, mode,
                  created_at, completed_at, status, winner_branch, disk_id,
                  checkpoint_ms, grep_ms, fork_ms, exec_ms, diff_ms,
                  tests_summary, posix_mutation_count, unauthorized_write_count,
                  cli_command
           FROM runs
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .all(limit);

      return rows.map((row) => ({
        runId: String(row.run_id),
        scenarioId: row.scenario_id as RunSummary["scenarioId"],
        scenarioTitle: String(row.scenario_title),
        targetPackage: String(row.target_package),
        mode: row.mode as RunSummary["mode"],
        createdAt: String(row.created_at),
        completedAt: row.completed_at ? String(row.completed_at) : null,
        status: row.status as RunSummary["status"],
        winnerBranch: row.winner_branch
          ? (String(row.winner_branch) as RunSummary["winnerBranch"])
          : null,
        diskId: String(row.disk_id),
        checkpointMs: row.checkpoint_ms !== null ? Number(row.checkpoint_ms) : null,
        grepMs: row.grep_ms !== null ? Number(row.grep_ms) : null,
        forkMs: row.fork_ms !== null ? Number(row.fork_ms) : null,
        execMs: row.exec_ms !== null ? Number(row.exec_ms) : null,
        diffMs: row.diff_ms !== null ? Number(row.diff_ms) : null,
        testsSummary: String(row.tests_summary),
        posixMutationCount: Number(row.posix_mutation_count),
        unauthorizedWriteCount: Number(row.unauthorized_write_count),
        cliCommand: String(row.cli_command),
      }));
    } finally {
      db.close();
    }
  }

  if (!existsSync(jsonlPath)) return [];
  const byId = new Map<string, RunResult>();
  const lines = readFileSync(jsonlPath, "utf8").split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as RunResult;
      byId.set(parsed.runId, parsed);
    } catch {
      // Skip malformed line
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map(summarizeRun);
}

export function getRunFromLedger(runId: string, cwd = process.cwd()): RunResult | null {
  const { sqlitePath, jsonlPath } = getLedgerPaths(cwd);
  const DatabaseSync = tryLoadDatabaseSync();

  if (DatabaseSync && existsSync(sqlitePath)) {
    const db = new DatabaseSync(sqlitePath);
    try {
      initSchema(db);
      const row = db
        .prepare("SELECT payload_json FROM runs WHERE run_id = ?")
        .get(runId);
      if (row && typeof row.payload_json === "string") {
        return JSON.parse(row.payload_json) as RunResult;
      }
    } finally {
      db.close();
    }
  }

  if (!existsSync(jsonlPath)) return null;
  const lines = readFileSync(jsonlPath, "utf8").split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(lines[i]) as RunResult;
      if (parsed.runId === runId) return parsed;
    } catch {
      // Skip
    }
  }
  return null;
}

export function getLedgerSqliteFilePath(cwd = process.cwd()): string {
  return getLedgerPaths(cwd).sqlitePath;
}
