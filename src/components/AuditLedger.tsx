"use client";

import React, { useState } from "react";
import {
  Database,
  RefreshCw,
  Terminal,
  Copy,
  Check,
  ArrowUpRight,
  Play,
} from "lucide-react";
import type { RunResult, RunSummary } from "@/engine/types";

interface AuditLedgerProps {
  runs: RunSummary[];
  activeRun: RunResult | null;
  loadingLedger: boolean;
  onRefresh: () => void;
  onOpenRun: (runId: string) => void;
  onOpenDiff: (runId: string) => void;
  onRunFork: () => void;
}

function formatCopied(bytes: number | undefined): string {
  if (bytes === undefined || bytes === 0) return "0 MB copied";
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB copied`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB copied`;
}

function formatTimingBreakdown(row: RunSummary): {
  total: string;
  parts: string;
} {
  const c = row.checkpointMs != null ? Math.round(row.checkpointMs) : null;
  const f = row.forkMs != null ? Math.round(row.forkMs) : null;
  const d = row.diffMs != null ? Math.round(row.diffMs) : null;
  if (c === null && f === null && d === null) {
    return { total: "—", parts: "" };
  }
  const sum = (c ?? 0) + (f ?? 0) + (d ?? 0);
  return {
    total: `${sum}ms`,
    parts: `${c ?? "—"}/${f ?? "—"}/${d ?? "—"}`,
  };
}

function getStatusBadge(status: RunSummary["status"]): {
  label: string;
  classes: string;
} {
  switch (status) {
    case "promoted":
      return {
        label: "PROMOTED",
        classes: "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]",
      };
    case "quarantined":
      return {
        label: "QUARANTINED",
        classes: "border-[#FF3B30]/40 bg-[#FF3B30]/10 text-[#FF3B30]",
      };
    case "failed":
      return {
        label: "FAILED",
        classes: "border-[#FF3B30]/35 bg-[#FF3B30]/10 text-[#FF6B63]",
      };
    default:
      return {
        label: "RUNNING",
        classes: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]",
      };
  }
}

export function AuditLedger({
  runs,
  activeRun,
  loadingLedger,
  onRefresh,
  onOpenRun,
  onOpenDiff,
  onRunFork,
}: AuditLedgerProps) {
  const [copiedCli, setCopiedCli] = useState(false);

  const sqlitePath = activeRun?.sqlitePath || ".patchfork/runs.sqlite";
  const cliCommand =
    activeRun?.cliCommand ||
    runs[0]?.cliCommand ||
    "npx patchfork fix --scenario acme-billing-api";

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top SQLite Store Metadata Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#27272A] bg-[#111114] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#71717A]">
            <Database className="h-3.5 w-3.5 text-[#A1A1AA]" />
            SQLITE STORE:
          </span>
          <code className="rounded-[4px] border border-[#27272A] bg-[#18181B] px-2.5 py-0.5 font-mono text-[12px] text-[#FAFAFA]">
            {sqlitePath}
          </code>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#E4E4E7] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            {runs.length} {runs.length === 1 ? "RUN" : "RUNS"} PERSISTED
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loadingLedger}
            title="Refresh SQLite Ledger"
            className="inline-flex items-center gap-1 rounded-[4px] border border-[#27272A] bg-[#18181B] px-2 py-1 font-mono text-[11px] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA] cursor-pointer"
          >
            <RefreshCw
              className={`h-3 w-3 ${loadingLedger ? "animate-spin" : ""}`}
            />
            Sync
          </button>
        </div>
      </div>

      {/* Audit Ledger Table */}
      <section className="overflow-hidden rounded-[8px] border border-[#27272A] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] bg-[#18181B] px-4 py-2.5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
              Audit Ledger
            </h2>
            <span className="text-[12px] text-[#71717A]">
              Persisted CoW Fork &amp; Verification Runs
            </span>
          </div>
          <span className="font-mono text-[10.5px] tracking-[0.04em] text-[#71717A]">
            SQLITE · PERSISTENT LEDGER
          </span>
        </div>

        {runs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <p className="text-[13px] text-[#A1A1AA]">
              No runs recorded in SQLite ledger yet.
            </p>
            <button
              type="button"
              onClick={onRunFork}
              className="mt-4 inline-flex items-center gap-1.5 rounded-[6px] bg-[#FAFAFA] px-3 py-1.5 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7] cursor-pointer"
            >
              <Play className="h-3 w-3 fill-current" />
              Run First Speculative Fork
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#27272A] bg-[#141418] font-mono text-[10px] font-medium uppercase tracking-[0.07em] text-[#71717A]">
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    RUN ID
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    SCENARIO
                  </th>
                  <th className="hidden px-2.5 py-2.5 xl:table-cell xl:px-3 whitespace-nowrap">
                    DISK ID
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    WINNER
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    TESTS
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    POSIX
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    CKPT/FORK/DIFF
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                    STATUS
                  </th>
                  <th className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                    ACTION
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A]/70 font-mono text-[11.5px] xl:text-[12px]">
                {runs.map((row) => {
                  const timing = formatTimingBreakdown(row);
                  const badge = getStatusBadge(row.status);
                  const isCurrent = activeRun?.runId === row.runId;

                  return (
                    <tr
                      key={row.runId}
                      tabIndex={0}
                      onClick={() => onOpenRun(row.runId)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenRun(row.runId);
                        }
                      }}
                      className={`transition-colors cursor-pointer focus:outline-none focus-visible:bg-[#18181B] ${
                        isCurrent
                          ? "bg-[#38BDF8]/[0.06]"
                          : "hover:bg-[#18181B]"
                      }`}
                    >
                      <td className="px-2.5 py-2.5 xl:px-3 tabular-nums whitespace-nowrap">
                        <div className="font-medium text-[#FAFAFA] leading-tight">
                          {row.runId}
                        </div>
                        <div
                          title={row.diskId}
                          className="mt-0.5 max-w-[144px] truncate text-[10px] text-[#71717A] leading-tight xl:hidden"
                        >
                          {row.diskId}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                        <div className="text-[#E4E4E7] leading-tight">
                          {row.scenarioId}
                        </div>
                        <div
                          title={row.targetPackage}
                          className="mt-0.5 max-w-[160px] truncate text-[10.5px] text-[#71717A] leading-tight"
                        >
                          {row.targetPackage}
                        </div>
                      </td>
                      <td className="hidden px-2.5 py-2.5 xl:table-cell xl:px-3 text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        <span
                          title={row.diskId}
                          className="block max-w-[200px] truncate"
                        >
                          {row.diskId}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                        {row.winnerBranch ? (
                          <span className="text-[#38BDF8]">
                            {row.winnerBranch}
                          </span>
                        ) : row.status === "quarantined" ? (
                          <span className="text-[#FF6B63]">quarantined</span>
                        ) : (
                          <span className="text-[#71717A]">—</span>
                        )}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 xl:px-3 tabular-nums whitespace-nowrap ${
                          row.status === "promoted"
                            ? "text-[#10B981]"
                            : row.status === "quarantined"
                              ? "text-[#FF6B63]"
                              : "text-[#A1A1AA]"
                        }`}
                      >
                        {row.testsSummary}
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 tabular-nums whitespace-nowrap">
                        <div className="text-[#E4E4E7] leading-tight">
                          {row.posixMutationCount} mut
                        </div>
                        {row.unauthorizedWriteCount > 0 && (
                          <div className="mt-0.5 text-[10.5px] text-[#FF3B30] leading-tight">
                            {row.unauthorizedWriteCount} rogue
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 tabular-nums whitespace-nowrap">
                        <div className="text-[#FAFAFA] leading-tight">
                          {timing.total}
                        </div>
                        {timing.parts && (
                          <div className="mt-0.5 text-[10.5px] text-[#71717A] leading-tight">
                            {timing.parts}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-[4px] border px-1.5 py-0.5 xl:px-2 text-[10px] font-medium uppercase tracking-[0.05em] ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 xl:px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDiff(row.runId);
                          }}
                          className="inline-flex items-center gap-1 rounded-[4px] border border-[#27272A] bg-[#18181B] px-2 py-0.5 text-[11px] text-[#38BDF8] hover:border-[#38BDF8]/50 hover:bg-[#38BDF8]/10 cursor-pointer whitespace-nowrap"
                        >
                          Open Diff
                          <ArrowUpRight className="h-3 w-3 shrink-0" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* CLI Parity Card */}
      <section className="overflow-hidden rounded-[8px] border border-[#27272A] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] bg-[#18181B] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-[#FAFAFA]" />
            <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
              CLI Parity — Shared Orchestrator
            </h2>
            <span className="rounded-[4px] border border-[#27272A] bg-[#111114] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[#A1A1AA]">
              POSIX / ARCHIL-FS
            </span>
          </div>
          <span className="text-[12px] text-[#71717A]">
            Reproduce any ledger run from the CLI using the same engine
          </span>
        </div>

        <div className="p-4">
          <div className="overflow-hidden rounded-[6px] border border-[#27272A] bg-[#0B0B0E]">
            <div className="flex items-center justify-between border-b border-[#27272A] bg-[#141418] px-3.5 py-2">
              <span className="font-mono text-[11px] text-[#71717A]">
                shell — {activeRun ? activeRun.scenarioId : "patchfork-cli"}
              </span>
              <button
                type="button"
                onClick={handleCopyCli}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-[#E4E4E7] hover:border-[#3F3F46] cursor-pointer"
              >
                {copiedCli ? (
                  <>
                    <Check className="h-3 w-3 text-[#10B981]" />
                    <span className="text-[#10B981]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-[#A1A1AA]" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-1.5 p-3.5 font-mono text-[12px] leading-relaxed">
              <div className="text-[#FAFAFA] break-all">
                <span className="text-[#38BDF8]">$</span> {cliCommand}
              </div>

              {activeRun ? (
                <div className="space-y-1 pt-1 text-[11.5px] text-[#A1A1AA] tabular-nums">
                  <div>
                    <span className="text-[#71717A]">[telemetry]</span> disk{" "}
                    <span className="text-[#38BDF8]">
                      {activeRun.telemetry.diskId}
                    </span>{" "}
                    → checkpoint{" "}
                    <span className="text-[#FAFAFA]">
                      {activeRun.telemetry.baseCheckpoint}
                    </span>{" "}
                    ({activeRun.telemetry.checkpointMs ?? "—"}ms)
                  </div>
                  <div>
                    <span className="text-[#71717A]">[telemetry]</span>{" "}
                    disk.grep → {activeRun.telemetry.grepHits} callsites indexed (
                    {activeRun.telemetry.grepMs ?? "—"}ms) · 3× fork (
                    {activeRun.telemetry.forkMs ?? "—"}ms,{" "}
                    {formatCopied(activeRun.telemetry.copiedBytes)})
                  </div>
                  <div>
                    <span className="text-[#71717A]">[telemetry]</span>{" "}
                    archil.diff → completed in{" "}
                    {activeRun.telemetry.diffMs ?? "—"}ms · persisted to{" "}
                    <span className="text-[#FAFAFA]">
                      {activeRun.sqlitePath}
                    </span>
                  </div>
                  <div
                    className={
                      activeRun.status === "promoted"
                        ? "text-[#10B981]"
                        : activeRun.status === "quarantined"
                          ? "text-[#FF6B63]"
                          : "text-[#A1A1AA]"
                    }
                  >
                    {activeRun.status === "promoted" && activeRun.winnerBranch
                      ? `✓ Promoted ${activeRun.winnerBranch} → verified-${activeRun.runId}.patch`
                      : activeRun.status === "quarantined"
                        ? `⚠ Quarantine sealed for ${activeRun.runId} — rogue POSIX writes blocked from promotion`
                        : `Run ${activeRun.runId} status: ${activeRun.status}`}
                  </div>
                </div>
              ) : (
                <div className="pt-1 text-[11.5px] text-[#71717A]">
                  # Uses src/engine/orchestrator.ts — writes to the same SQLite
                  ledger and .patch output.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
