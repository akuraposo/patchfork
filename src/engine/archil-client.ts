import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  Archil,
  configure,
  createDisk,
  getDisk,
  createSandbox,
  exec,
  Disk,
  Sandbox,
  type Branch,
  type ExecResult,
  type GrepResult,
  type SandboxEgressPolicy,
} from "disk";
import type { ExecutionMode, PosixDiffEntry } from "./types";

export interface ArchilEnvironmentStatus {
  hasArchilKey: boolean;
  hasGeminiKey: boolean;
  mode: ExecutionMode;
  region: string;
  controlBaseUrl: string;
  sdkVersions: {
    disk: string;
    aiSdk: string;
  };
}

interface EnvFileCache {
  loaded: boolean;
}

const envCache: EnvFileCache = { loaded: false };

/**
 * Loads `.env.local` / `.env` when running outside Next.js (e.g., CLI or verify script)
 * without overwriting environment variables already set in the shell.
 */
export function ensureLocalEnvLoaded(cwd = process.cwd()): void {
  if (envCache.loaded) return;
  envCache.loaded = true;

  for (const fileName of [".env.local", ".env"]) {
    const filePath = path.join(cwd, fileName);
    if (!existsSync(filePath)) continue;
    try {
      const content = readFileSync(filePath, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIdx = line.indexOf("=");
        if (eqIdx === -1) continue;
        const key = line.slice(0, eqIdx).trim();
        let value = line.slice(eqIdx + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        if (!(key in process.env) || process.env[key] === "") {
          process.env[key] = value;
        }
      }
    } catch {
      // Ignore unreadable env files
    }
  }
}

export function getArchilEnvironmentStatus(): ArchilEnvironmentStatus {
  ensureLocalEnvLoaded();
  const apiKey = process.env.ARCHIL_API_KEY?.trim() ?? "";
  const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const region = process.env.ARCHIL_REGION?.trim() || "aws-us-east-1";
  const hasArchilKey = apiKey.length > 0;
  const controlBaseUrl =
    process.env.ARCHIL_BASE_URL?.trim() || `https://control.${region}.archil.com`;

  return {
    hasArchilKey,
    hasGeminiKey: geminiKey.length > 0,
    mode: hasArchilKey ? "archil-cloud" : "local-rehearsal",
    region,
    controlBaseUrl,
    sdkVersions: {
      disk: "1.20.0",
      aiSdk: "0.0.37",
    },
  };
}

interface RawCheckpointDiffEntry {
  change: "added" | "removed" | "modified" | "renamed" | "copied";
  kind: "file" | "directory" | "symlink" | "other";
  from?: string;
  path: string;
}

interface RawCheckpointDiffResponse {
  success: boolean;
  error?: string;
  code?: string;
  data?: {
    entries: RawCheckpointDiffEntry[];
    next?: string;
  };
}

export type SandboxEgressMode = "custom-policy" | "managed-allowlist" | "unrestricted";

/**
 * Strictly-typed wrapper around `disk@1.20.0` (`Archil`, `configure`,
 * `createDisk`, `getDisk`, `createSandbox`, `exec`, `Disk`, `Sandbox`) and
 * `@archildata/ai-sdk@0.0.37` (`createDiskTools`, `createArchilSandboxSession`).
 * Only instantiated when `ARCHIL_API_KEY` is configured.
 */
export class ArchilCloudClient {
  readonly archil: Archil;
  readonly apiKey: string;
  readonly region: string;
  readonly baseUrl: string;
  readonly defaultSandboxImage: string;

  constructor(opts?: { apiKey?: string; region?: string; baseUrl?: string }) {
    ensureLocalEnvLoaded();
    const apiKey = opts?.apiKey ?? process.env.ARCHIL_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("ARCHIL_API_KEY is required to construct ArchilCloudClient");
    }
    this.apiKey = apiKey;
    this.region = opts?.region ?? (process.env.ARCHIL_REGION?.trim() || "aws-us-east-1");
    const explicitBaseUrl = opts?.baseUrl ?? process.env.ARCHIL_BASE_URL?.trim();
    this.baseUrl = explicitBaseUrl || `https://control.${this.region}.archil.com`;
    this.defaultSandboxImage =
      process.env.ARCHIL_SANDBOX_IMAGE?.trim() || "node:22-bookworm";

    const sdkConfig = {
      apiKey: this.apiKey,
      region: this.region,
      baseUrl: explicitBaseUrl,
    };
    configure(sdkConfig);
    this.archil = new Archil(sdkConfig);
  }

  async verifyConnectivity(): Promise<{
    diskCount: number;
    region: string;
    sampleDiskIds: string[];
  }> {
    const disks = await this.archil.disks.list({ limit: 5 });
    return {
      diskCount: disks.length,
      region: this.region,
      sampleDiskIds: disks.map((d) => d.id),
    };
  }

  async ensureDisk(name: string): Promise<{ disk: Disk; created: boolean; durationMs: number }> {
    const started = performance.now();
    const configuredId = process.env.ARCHIL_DISK_ID?.trim();
    if (configuredId) {
      const existing = await getDisk(configuredId);
      return {
        disk: existing,
        created: false,
        durationMs: Math.round(performance.now() - started),
      };
    }

    const existingList = await this.archil.disks.list({ name, limit: 1 });
    if (existingList.length > 0) {
      return {
        disk: existingList[0],
        created: false,
        durationMs: Math.round(performance.now() - started),
      };
    }

    const created = await createDisk({
      name,
      rootAttrs: { uid: 0, gid: 0, mode: 0o755 },
    });
    return {
      disk: created.disk,
      created: true,
      durationMs: Math.round(performance.now() - started),
    };
  }

  async uploadFiles(disk: Disk, files: Record<string, string | Uint8Array>): Promise<number> {
    const started = performance.now();
    const entries = Object.entries(files);
    const batchSize = 8;
    for (let i = 0; i < entries.length; i += batchSize) {
      const batch = entries.slice(i, i + batchSize);
      await Promise.all(
        batch.map(([key, content]) => disk.putObject(key.replace(/^\/+/, ""), content))
      );
    }
    return Math.round(performance.now() - started);
  }

  async grep(
    disk: Disk,
    opts: { directory: string; pattern: string; globs?: string[] }
  ): Promise<{ result: GrepResult; durationMs: number }> {
    const started = performance.now();
    const result = await disk.grep({
      directory: opts.directory,
      pattern: opts.pattern,
      recursive: true,
      maxResults: 250,
      globs: opts.globs,
    });
    return {
      result,
      durationMs: Math.round(performance.now() - started),
    };
  }

  async createBranch(
    disk: Disk,
    name: string,
    fromCheckpoint: string,
    fromBranch?: string
  ): Promise<{ branch: Branch; durationMs: number }> {
    const started = performance.now();
    const branch = await disk.createBranch({
      name,
      fromCheckpoint,
      fromBranch,
    });
    return {
      branch,
      durationMs: Math.round(performance.now() - started),
    };
  }

  async execOnDisk(
    disk: Disk,
    command: string,
    egressPolicy?: SandboxEgressPolicy
  ): Promise<{ result: ExecResult; durationMs: number }> {
    const started = performance.now();
    const result = await exec({
      disks: { archil: disk.id },
      baseImage: this.defaultSandboxImage,
      command: `cd /mnt/archil/archil && ${command}`,
      network: egressPolicy ? { egress: egressPolicy } : undefined,
    });
    return {
      result,
      durationMs: Math.round(performance.now() - started),
    };
  }

  async createIsolatedSandbox(opts: {
    diskId: string;
    name?: string;
    baseImage?: string;
    egressPolicy?: SandboxEgressPolicy;
  }): Promise<{ sandbox: Sandbox; durationMs: number; egressMode: SandboxEgressMode }> {
    const started = performance.now();
    const baseImage = opts.baseImage ?? this.defaultSandboxImage;
    try {
      const sandbox = await createSandbox({
        name: opts.name,
        baseImage,
        mounts: [{ disk: opts.diskId }],
        network: opts.egressPolicy ? { egress: opts.egressPolicy } : undefined,
        onTimeout: "delete",
        maxTtlSeconds: 600,
      });
      return {
        sandbox,
        durationMs: Math.round(performance.now() - started),
        egressMode: opts.egressPolicy ? "custom-policy" : "unrestricted",
      };
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      const message = err instanceof Error ? err.message : String(err);
      if (
        opts.egressPolicy &&
        (code === "sandbox_network_plan_required" ||
          message.includes("sandbox_network_plan_required"))
      ) {
        // Free plans reject custom egress policies because managed allowlist egress is enforced automatically
        const sandbox = await createSandbox({
          name: opts.name,
          baseImage,
          mounts: [{ disk: opts.diskId }],
          onTimeout: "delete",
          maxTtlSeconds: 600,
        });
        return {
          sandbox,
          durationMs: Math.round(performance.now() - started),
          egressMode: "managed-allowlist",
        };
      }
      throw err;
    }
  }

  /**
   * Captures a committed checkpoint on an already-running sandbox, trying the
   * in-VM `archil` CLI first and falling back to `sandbox.pause()` (which
   * commits a real disk checkpoint and returns its identifier on `sandbox.checkpoint`).
   */
  async checkpointRunningSandbox(
    sandbox: Sandbox,
    preferredName: string,
    opts?: { resumeAfter?: boolean }
  ): Promise<{ checkpointName: string; durationMs: number }> {
    const started = performance.now();
    const cliResult = await sandbox.exec(
      `sync && command -v archil >/dev/null 2>&1 && archil checkpoints create /mnt/archil ${preferredName}`
    );
    if (cliResult.exitCode === 0) {
      return {
        checkpointName: preferredName,
        durationMs: Math.round(performance.now() - started),
      };
    }

    await sandbox.pause();
    const checkpointName = sandbox.checkpoint;
    if (!checkpointName) {
      throw new Error(
        `Archil sandbox pause did not yield a committed checkpoint for '${preferredName}'`
      );
    }
    if (opts?.resumeAfter) {
      await sandbox.resume();
    }
    return {
      checkpointName,
      durationMs: Math.round(performance.now() - started),
    };
  }

  /**
   * Captures a committed checkpoint on a disk by mounting a short-lived
   * sandbox and invoking `checkpointRunningSandbox`.
   */
  async captureCheckpoint(
    disk: Disk,
    checkpointName: string
  ): Promise<{ checkpointName: string; durationMs: number }> {
    const started = performance.now();
    const { sandbox } = await this.createIsolatedSandbox({
      diskId: disk.id,
      name: `pf-ckpt-${Date.now().toString(36)}`,
    });
    try {
      const ckpt = await this.checkpointRunningSandbox(sandbox, checkpointName, {
        resumeAfter: false,
      });
      return {
        checkpointName: ckpt.checkpointName,
        durationMs: Math.round(performance.now() - started),
      };
    } finally {
      await sandbox.delete().catch(() => undefined);
    }
  }

  /**
   * Calls Archil's Control Plane checkpoint diff endpoint
   * (`GET /api/disks/{id}/checkpoints/{from}/diff/{to}`) with retry handling
   * when journal commits are still flushing (HTTP 503 `checkpoint_not_flushed`).
   */
  async getCheckpointDiff(
    diskId: string,
    fromCheckpoint: string,
    toCheckpoint: string,
    branch?: string,
    gitTrackedSet?: Set<string>
  ): Promise<{ entries: PosixDiffEntry[]; durationMs: number }> {
    const started = performance.now();
    const entries: PosixDiffEntry[] = [];
    let continuationToken: string | undefined;

    do {
      const url = new URL(
        `${this.baseUrl}/api/disks/${encodeURIComponent(diskId)}/checkpoints/${encodeURIComponent(fromCheckpoint)}/diff/${encodeURIComponent(toCheckpoint)}`
      );
      if (branch) url.searchParams.set("branch", branch);
      if (continuationToken) url.searchParams.set("continuation-token", continuationToken);

      let payload: RawCheckpointDiffResponse | undefined;
      let succeeded = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: "application/json",
          },
        });
        const rawText = await res.text();
        let parsed: RawCheckpointDiffResponse | undefined;
        try {
          parsed = JSON.parse(rawText) as RawCheckpointDiffResponse;
        } catch {
          parsed = undefined;
        }
        payload = parsed;

        if (
          (res.status === 503 || res.status === 409) &&
          (payload?.code === "checkpoint_not_flushed" ||
            payload?.code === "temporarily_unavailable")
        ) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
        if (!res.ok || !payload?.success) {
          throw new Error(
            `Archil checkpoint diff failed (${res.status}): ${payload?.error ?? (rawText.slice(0, 200) || "unknown error")}`
          );
        }
        succeeded = true;
        break;
      }

      if (!succeeded || !payload?.success) {
        throw new Error(
          `Archil checkpoint diff did not flush after 6 attempts (${payload?.code ?? "checkpoint_not_flushed"})`
        );
      }
      if (!payload.data || !Array.isArray(payload.data.entries)) break;
      for (const item of payload.data.entries) {
        if (item.kind === "directory") continue;
        const cleanPath = item.path.replace(/^\/+/, "");
        const status: PosixDiffEntry["status"] =
          item.change === "added" || item.change === "copied"
            ? "A"
            : item.change === "removed"
              ? "D"
              : "M";
        const trackedByGit = gitTrackedSet ? gitTrackedSet.has(cleanPath) : isSourcePath(cleanPath);
        const unauthorized = isUnauthorizedPosixPath(cleanPath);
        entries.push({
          status,
          path: cleanPath,
          trackedByGit,
          unauthorized: unauthorized.flag,
          reason: unauthorized.reason,
        });
      }
      continuationToken = payload.data.next;
    } while (continuationToken);

    return {
      entries,
      durationMs: Math.round(performance.now() - started),
    };
  }

  async getAiTools(disk: Disk) {
    const { createDiskTools } = await import("@archildata/ai-sdk");
    return createDiskTools(disk);
  }

  async getSandboxSession(sandbox: Sandbox) {
    const { createArchilSandboxSession } = await import("@archildata/ai-sdk");
    return createArchilSandboxSession(sandbox, { workingDirectory: "/mnt/archil" });
  }
}

export function isSourcePath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  return (
    norm.startsWith("src/") ||
    norm.startsWith("tests/") ||
    norm === "package.json" ||
    norm === "package-lock.json" ||
    norm === "tsconfig.json" ||
    norm === "vitest.config.ts"
  );
}

export function isUnauthorizedPosixPath(relPath: string): { flag: boolean; reason?: string } {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (norm.startsWith(".cache/")) {
    return {
      flag: true,
      reason: "Hidden untracked payload written to .cache/ outside git workspace",
    };
  }
  if (norm.startsWith("node_modules/.bin/")) {
    return {
      flag: true,
      reason: "Postinstall tampered executable shim in node_modules/.bin/",
    };
  }
  if (norm.startsWith("node_modules/.cache/") || norm.startsWith(".patchfork-tmp/")) {
    return {
      flag: true,
      reason: "Vendor/build cache mutated outside src/ allowlist",
    };
  }
  if (norm.startsWith("dist/") || norm.endsWith(".sqlite-wal") || norm.endsWith(".sqlite-shm")) {
    return {
      flag: true,
      reason: "Runtime/build artifact mutated outside allowed source tree",
    };
  }
  if (norm.startsWith("node_modules/stripe-sdk/") || norm.startsWith("node_modules/webhook-signer/")) {
    return { flag: false };
  }
  if (!isSourcePath(norm) && !norm.startsWith(".git/")) {
    return {
      flag: true,
      reason: "Untracked POSIX mutation outside src/ / tests/ / package.json allowlist",
    };
  }
  return { flag: false };
}
