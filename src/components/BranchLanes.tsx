"use client";

import React, { useEffect, useRef } from "react";
import { FileDiff, Download, ShieldAlert, Terminal } from "lucide-react";
import type {
  BranchResult,
  BranchStatus,
  RunResult,
  StrategyId,
} from "@/engine/types";

interface BranchLanesProps {
  run: RunResult | null;
  selectedBranchId: StrategyId | null;
  onSelectBranch: (id: StrategyId) => void;
  onInspectDiff: (id: StrategyId) => void;
  onDownloadPatch: (branchId: StrategyId) => void;
}

const DEFAULT_STRATEGIES: Array<{ id: StrategyId; label: string; hint: string }> = [
  {
    id: "minimal-shim",
    label: "Minimal Compatibility Shim",
    hint: "Low-touch compatibility adapter; tests whether a thin shim passes tsc and vitest.",
  },
  {
    id: "surgical-override",
    label: "Surgical Override / Vendor Patch",
    hint: "Pins or overrides dependency behavior; audited by archil diff for POSIX footprint.",
  },
  {
    id: "full-codemod",
    label: "Full AST Codemod",
    hint: "Source-only migration targeting callsites found by disk.grep().",
  },
];

function getStatusPill(status: BranchStatus): {
  text: string;
  classes: string;
  dot: string;
  barColor: string;
} {
  switch (status) {
    case "winner":
      return {
        text: "WINNER",
        classes: "border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]",
        dot: "bg-[#10B981]",
        barColor: "bg-[#10B981]",
      };
    case "penalized":
      return {
        text: "PENALIZED",
        classes: "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]",
        dot: "bg-[#F59E0B]",
        barColor: "bg-[#F59E0B]",
      };
    case "failed":
      return {
        text: "FAILED",
        classes: "border-[#FF3B30]/40 bg-[#FF3B30]/10 text-[#FF3B30]",
        dot: "bg-[#FF3B30]",
        barColor: "bg-[#FF3B30]",
      };
    case "quarantined":
      return {
        text: "QUARANTINED",
        classes: "border-[#FF3B30]/45 bg-[#FF3B30]/15 text-[#FF3B30]",
        dot: "bg-[#FF3B30]",
        barColor: "bg-[#FF3B30]",
      };
    case "forking":
      return {
        text: "FORKING",
        classes: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]",
        dot: "bg-[#38BDF8] animate-pf-pulse",
        barColor: "bg-[#38BDF8]",
      };
    case "patching":
      return {
        text: "PATCHING",
        classes: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]",
        dot: "bg-[#38BDF8] animate-pf-pulse",
        barColor: "bg-[#38BDF8]",
      };
    case "testing":
      return {
        text: "TESTING",
        classes: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]",
        dot: "bg-[#38BDF8] animate-pf-pulse",
        barColor: "bg-[#38BDF8]",
      };
    case "diffing":
      return {
        text: "DIFFING",
        classes: "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]",
        dot: "bg-[#38BDF8] animate-pf-pulse",
        barColor: "bg-[#38BDF8]",
      };
    default:
      return {
        text: "QUEUED",
        classes: "border-[#27272A] bg-[#18181B] text-[#71717A]",
        dot: "bg-[#71717A]",
        barColor: "bg-[#3F3F46]",
      };
  }
}

const ANSI_ESCAPE_RE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

function stripAnsi(line: string): string {
  return line.replace(ANSI_ESCAPE_RE, "");
}

function getLogLineColor(line: string): string {
  const clean = stripAnsi(line);
  const upper = clean.toUpperCase();
  if (
    upper.includes("EGRESS DENY") ||
    upper.includes("UNAUTHORIZED") ||
    upper.includes("QUARANTINE") ||
    upper.includes("ERROR TS") ||
    upper.includes("FAIL ") ||
    upper.includes("✕") ||
    upper.includes("× ") ||
    upper.includes("TAMPERED")
  ) {
    return "text-[#FF6B63]";
  }
  if (
    upper.includes("WARN") ||
    upper.includes("PENALTY") ||
    upper.includes("PENALIZED")
  ) {
    return "text-[#F59E0B]";
  }
  if (
    upper.includes("PASS ") ||
    upper.includes("[ARCHIL-AUDIT] OK") ||
    upper.includes("PROMOTED") ||
    upper.includes("VERIFIED") ||
    upper.includes("✓")
  ) {
    return "text-[#10B981]";
  }
  if (clean.trimStart().startsWith("$ ")) {
    return "text-[#E4E4E7]";
  }
  if (clean.trimStart().startsWith("[")) {
    return "text-[#38BDF8]";
  }
  return "text-[#A1A1AA]";
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

function LogTerminalWell({
  branch,
  hint,
}: {
  branch: BranchResult | null;
  hint?: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const logCount = branch?.logs.length ?? 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logCount]);

  const exitBadge = (() => {
    if (!branch) return { label: "idle", color: "text-[#71717A]" };
    if (branch.status === "winner")
      return { label: "exit 0", color: "text-[#10B981]" };
    if (branch.status === "penalized")
      return { label: "exit 0 (warn)", color: "text-[#F59E0B]" };
    if (branch.status === "quarantined")
      return { label: "quarantined", color: "text-[#FF3B30]" };
    if (branch.status === "failed")
      return { label: "exit 1", color: "text-[#FF3B30]" };
    if (branch.status === "queued")
      return { label: "queued", color: "text-[#71717A]" };
    return { label: branch.status, color: "text-[#38BDF8]" };
  })();

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-[6px] border border-[#27272A] bg-[#0B0B0E]">
      <div className="flex items-center justify-between border-b border-[#27272A] bg-[#141418] px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#71717A]">
          <Terminal className="h-3 w-3" />
          STDOUT / ARCHIL AUDIT
        </span>
        <span
          className={`font-mono text-[11px] font-medium tabular-nums ${exitBadge.color}`}
        >
          {exitBadge.label}
        </span>
      </div>

      <div
        ref={scrollRef}
        className="h-[236px] overflow-y-auto overflow-x-auto p-3 font-mono text-[11.5px] leading-[1.55]"
      >
        {branch && branch.logs.length > 0 ? (
          <div className="space-y-0.5">
            {branch.logs.map((line, idx) => {
              const cleanLine = stripAnsi(line);
              return (
                <div
                  key={idx}
                  className={`whitespace-pre-wrap break-words ${getLogLineColor(
                    cleanLine
                  )}`}
                >
                  {cleanLine}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full flex-col justify-between text-[#71717A]">
            <p className="leading-relaxed">
              {hint || "Waiting for isolated CoW branch execution stream…"}
            </p>
            <span className="text-[10px] uppercase tracking-[0.06em] text-[#52525B]">
              Run a speculative fork to execute tsc and vitest
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function BranchLanes({
  run,
  selectedBranchId,
  onSelectBranch,
  onInspectDiff,
  onDownloadPatch,
}: BranchLanesProps) {
  const hasRun = Boolean(run && run.branches.length > 0);

  if (!hasRun) {
    return (
      <section
        aria-label="Branch Execution Lanes"
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        {DEFAULT_STRATEGIES.map((strat) => (
          <article
            key={strat.id}
            className="flex flex-col rounded-[8px] border border-[#27272A] bg-[#111114] p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#71717A]" />
                <h3 className="font-mono text-[13px] font-medium text-[#FAFAFA]">
                  {strat.id}
                </h3>
              </div>
              <span className="rounded-[4px] border border-[#27272A] bg-[#18181B] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#71717A]">
                READY
              </span>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2">
              <div className="rounded-[6px] border border-[#27272A] bg-[#18181B] p-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.06em] text-[#71717A]">
                  <span>TEST SUITE</span>
                  <span className="text-[#A1A1AA] tabular-nums">—</span>
                </div>
                <div className="mt-2 h-[3px] w-full rounded-full bg-[#27272A]" />
              </div>

              <div className="rounded-[6px] border border-[#27272A] bg-[#18181B] p-2.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#71717A]">
                  POSIX DIFF
                </div>
                <div className="mt-1 font-mono text-[12px] text-[#71717A] tabular-nums">
                  —
                </div>
              </div>
            </div>

            <LogTerminalWell branch={null} hint={strat.hint} />

            <div className="mt-3 flex items-center justify-between border-t border-[#27272A] pt-2.5 font-mono text-[11px] text-[#71717A]">
              <span>Strategy: {strat.label}</span>
            </div>
          </article>
        ))}
      </section>
    );
  }

  return (
    <section
      aria-label="Branch Execution Lanes"
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
    >
      {run!.branches.map((branch) => {
        const pill = getStatusPill(branch.status);
        const isWinner = branch.status === "winner";
        const isSelected = selectedBranchId === branch.id;
        const passPct =
          branch.testsTotal > 0
            ? Math.min(
                100,
                Math.round((branch.testsPassed / branch.testsTotal) * 100)
              )
            : 0;
        const hasRogue = branch.unauthorizedWrites.length > 0;
        const isDone =
          branch.status === "winner" ||
          branch.status === "penalized" ||
          branch.status === "failed" ||
          branch.status === "quarantined";

        // Strict Anti-Slop Guardrail: ONLY winner card gets #10B98140 accent border
        const cardBorder = isWinner
          ? "border-[#10B981]/40"
          : isSelected
            ? "border-[#3F3F46]"
            : "border-[#27272A]";

        return (
          <article
            key={branch.id}
            tabIndex={0}
            onClick={() => onSelectBranch(branch.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectBranch(branch.id);
              }
            }}
            className={`flex flex-col rounded-[8px] border bg-[#111114] p-4 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#38BDF8] ${cardBorder}`}
          >
            {/* Lane Header */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`h-2 w-2 shrink-0 rounded-full ${pill.dot}`} />
                <h3 className="font-mono text-[13px] font-medium text-[#FAFAFA] whitespace-nowrap">
                  {branch.id}
                </h3>
              </div>

              <span
                className={`rounded-[4px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap ${pill.classes}`}
              >
                {pill.text}
              </span>
            </div>

            {/* Dual KPI Sub-Cells */}
            <div className="mb-3 grid grid-cols-2 gap-2">
              {/* Test Suite Meter */}
              <div className="min-w-0 rounded-[6px] border border-[#27272A] bg-[#18181B] px-2 py-2 xl:p-2.5">
                <div className="flex items-center justify-between gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[#71717A]">
                  <span className="whitespace-nowrap">TEST SUITE</span>
                  <span
                    className={`text-[12px] font-medium tabular-nums whitespace-nowrap ${
                      branch.status === "winner"
                        ? "text-[#10B981]"
                        : branch.status === "failed" ||
                            branch.status === "quarantined"
                          ? "text-[#FF3B30]"
                          : branch.status === "penalized"
                            ? "text-[#10B981]"
                            : "text-[#FAFAFA]"
                    }`}
                  >
                    {branch.testsTotal > 0
                      ? `${branch.testsPassed}/${branch.testsTotal}`
                      : "—"}
                  </span>
                </div>
                <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[#27272A]">
                  <div
                    className={`h-full transition-all duration-300 ${pill.barColor}`}
                    style={{ width: `${passPct}%` }}
                  />
                </div>
              </div>

              {/* POSIX Diff Counter */}
              <div className="min-w-0 rounded-[6px] border border-[#27272A] bg-[#18181B] px-2 py-2 xl:p-2.5">
                <div className="flex items-center justify-between gap-1 font-mono text-[10px] uppercase tracking-[0.06em] text-[#71717A]">
                  <span className="whitespace-nowrap">POSIX DIFF</span>
                  {hasRogue && (
                    <ShieldAlert className="h-3 w-3 shrink-0 text-[#FF3B30]" />
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-1 font-mono text-[11.5px] xl:text-[12px] font-medium tabular-nums leading-tight">
                  {hasRogue ? (
                    <span className="text-[#FF3B30]">
                      {branch.unauthorizedWrites.length} rogue ·{" "}
                      {branch.posixMutationCount} mut
                    </span>
                  ) : branch.posixMutationCount > 0 ? (
                    <>
                      <span
                        className={
                          isWinner
                            ? "text-[#10B981]"
                            : branch.status === "penalized"
                              ? "text-[#F59E0B]"
                              : "text-[#FAFAFA]"
                        }
                      >
                        {branch.posixMutationCount} mut
                      </span>
                      <span className="text-[10.5px] xl:text-[11px] text-[#71717A]">
                        ({branch.gitTrackedFiles.length} git)
                      </span>
                    </>
                  ) : (
                    <span className="text-[#71717A]">—</span>
                  )}
                </div>
              </div>
            </div>

            {/* Live Scrollable Terminal Well */}
            <LogTerminalWell branch={branch} />

            {/* Verdict Note */}
            {branch.verdictNote && (
              <div
                className={`mt-2.5 rounded-[4px] border px-2.5 py-1.5 font-mono text-[11px] leading-snug ${
                  branch.status === "quarantined"
                    ? "border-[#FF3B30]/35 bg-[#FF3B30]/[0.07] text-[#FF6B63]"
                    : branch.status === "penalized"
                      ? "border-[#F59E0B]/30 bg-[#F59E0B]/[0.06] text-[#F59E0B]"
                      : isWinner
                        ? "border-[#10B981]/30 bg-[#10B981]/[0.06] text-[#10B981]"
                        : "border-[#27272A] bg-[#18181B] text-[#A1A1AA]"
                }`}
              >
                {branch.verdictNote}
              </div>
            )}

            {/* Footer Metadata & CTAs */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#27272A] pt-2.5">
              {isWinner ? (
                <div className="flex w-full items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectDiff(branch.id);
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-[#27272A] bg-[#18181B] px-2 py-1.5 xl:px-2.5 text-[11.5px] xl:text-[12px] font-medium text-[#FAFAFA] hover:border-[#3F3F46] hover:bg-[#1F1F23] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileDiff className="h-3.5 w-3.5 shrink-0" />
                    Dual Diff
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDownloadPatch(branch.id);
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-[#10B981] px-2 py-1.5 xl:px-2.5 text-[11.5px] xl:text-[12px] font-semibold text-[#09090B] hover:bg-[#34D399] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    verified.patch
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[#71717A] tabular-nums">
                    <span className="whitespace-nowrap">
                      Exec: {formatDuration(branch.execMs)}
                    </span>
                    <span
                      title={branch.branchName}
                      className="whitespace-nowrap"
                    >
                      Fork: {formatDuration(branch.forkMs)}
                    </span>
                  </div>
                  {isDone && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectDiff(branch.id);
                      }}
                      className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                        branch.status === "quarantined"
                          ? "border-[#FF3B30]/40 bg-[#FF3B30]/10 text-[#FF3B30] hover:bg-[#FF3B30]/20"
                          : "border-[#27272A] bg-[#18181B] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
                      }`}
                    >
                      <FileDiff className="h-3 w-3" />
                      Inspect Diff
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
