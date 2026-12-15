"use client";

import React from "react";
import { Check, ShieldAlert, Loader2, GitBranch } from "lucide-react";
import type {
  BranchResult,
  BranchStatus,
  RunResult,
  StrategyId,
} from "@/engine/types";

interface BranchGraphProps {
  run: RunResult | null;
  selectedBranchId: StrategyId | null;
  onSelectBranch: (id: StrategyId) => void;
  onInspectDiff: (id: StrategyId) => void;
}

const DEFAULT_BRANCH_IDS: StrategyId[] = [
  "minimal-shim",
  "surgical-override",
  "full-codemod",
];

function isActiveStatus(status: BranchStatus): boolean {
  return (
    status === "forking" ||
    status === "patching" ||
    status === "testing" ||
    status === "diffing"
  );
}

function getEdgeColor(status: BranchStatus): string {
  switch (status) {
    case "winner":
      return "#10B981";
    case "penalized":
      return "#F59E0B";
    case "failed":
    case "quarantined":
      return "#FF3B30";
    case "forking":
    case "patching":
    case "testing":
    case "diffing":
      return "#38BDF8";
    default:
      return "#3F3F46";
  }
}

function getDotClass(status: BranchStatus): string {
  switch (status) {
    case "winner":
      return "bg-[#10B981]";
    case "penalized":
      return "bg-[#F59E0B]";
    case "failed":
    case "quarantined":
      return "bg-[#FF3B30]";
    case "forking":
    case "patching":
    case "testing":
    case "diffing":
      return "bg-[#38BDF8] animate-pf-pulse";
    default:
      return "bg-[#71717A]";
  }
}

function getRowBorderClass(status: BranchStatus, selected: boolean): string {
  if (status === "winner") {
    return selected
      ? "border-[#10B981]/60 bg-[#10B981]/[0.07]"
      : "border-[#10B981]/40 bg-[#10B981]/[0.04]";
  }
  if (status === "quarantined") {
    return selected
      ? "border-[#FF3B30]/60 bg-[#FF3B30]/[0.08]"
      : "border-[#FF3B30]/35 bg-[#FF3B30]/[0.04]";
  }
  if (selected) {
    return "border-[#3F3F46] bg-[#18181B]";
  }
  return "border-[#27272A] bg-[#151519] hover:border-[#3F3F46]";
}

function getStatusText(branch: BranchResult): {
  label: string;
  colorClass: string;
} {
  const ratio =
    branch.testsTotal > 0 ? `${branch.testsPassed}/${branch.testsTotal}` : "";
  switch (branch.status) {
    case "winner":
      return {
        label: ratio ? `WINNER ${ratio}` : "WINNER",
        colorClass: "text-[#10B981]",
      };
    case "penalized":
      return {
        label: ratio ? `PENALIZED ${ratio}` : "PENALIZED",
        colorClass: "text-[#F59E0B]",
      };
    case "failed":
      return {
        label: ratio ? `FAILED ${ratio}` : "FAILED",
        colorClass: "text-[#FF3B30]",
      };
    case "quarantined":
      return {
        label: `QUARANTINED (${branch.unauthorizedWrites.length} rogue)`,
        colorClass: "text-[#FF3B30]",
      };
    case "forking":
      return { label: "FORKING…", colorClass: "text-[#38BDF8]" };
    case "patching":
      return { label: "PATCHING…", colorClass: "text-[#38BDF8]" };
    case "testing":
      return { label: "TESTING…", colorClass: "text-[#38BDF8]" };
    case "diffing":
      return { label: "DIFFING…", colorClass: "text-[#38BDF8]" };
    default:
      return { label: "QUEUED", colorClass: "text-[#71717A]" };
  }
}

function formatPatchSize(patch: string): string {
  const bytes = new TextEncoder().encode(patch).length;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function BranchGraph({
  run,
  selectedBranchId,
  onSelectBranch,
  onInspectDiff,
}: BranchGraphProps) {
  const branches: BranchResult[] =
    run && run.branches.length > 0
      ? run.branches
      : DEFAULT_BRANCH_IDS.map((id) => ({
          id,
          label: id,
          branchName: `cow-${id}`,
          status: "queued" as BranchStatus,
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
          verdictNote: "Awaiting speculative fork run",
        }));

  const winner =
    run?.winnerBranch != null
      ? branches.find((b) => b.id === run.winnerBranch) ?? null
      : null;

  const quarantinedBranch =
    branches.find((b) => b.status === "quarantined") ?? null;

  const checkpointName = run?.telemetry.baseCheckpoint || "hydrated-base";

  return (
    <section
      aria-label="Speculative CoW Execution DAG"
      className="rounded-[8px] border border-[#27272A] bg-[#111114] p-4"
    >
      {/* Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[13px] font-semibold text-[#FAFAFA]">
            Speculative CoW Execution DAG
          </h2>
          <span className="rounded-[4px] border border-[#27272A] bg-[#18181B] px-2 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
            {checkpointName}
          </span>
          {run && (
            <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
              {run.targetPackage}
            </span>
          )}
        </div>

        {/* Status Legend */}
        <div className="flex items-center gap-4 text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FF3B30]" />
            Failed / Quarantined
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
            Penalized
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            Winner
          </span>
        </div>
      </div>

      {/* Horizontal DAG Layout */}
      <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[172px_72px_minmax(0,1fr)] xl:grid-cols-[196px_100px_minmax(0,1fr)_224px]">
        {/* Left Root Node: hydrated-base */}
        <div className="rounded-[6px] border border-[#27272A] bg-[#18181B] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                run?.status === "running"
                  ? "bg-[#38BDF8] animate-pf-pulse"
                  : run
                    ? "bg-[#38BDF8]"
                    : "bg-[#71717A]"
              }`}
            />
            <span className="font-mono text-[12px] font-medium text-[#FAFAFA] whitespace-nowrap">
              hydrated-base
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 font-mono text-[10px] text-[#71717A] tabular-nums">
            <span className="whitespace-nowrap">
              {run?.mode === "archil-cloud" ? "Archil CoW rootfs" : "Base snapshot"}
            </span>
            {run?.telemetry.checkpointMs != null && (
              <span className="text-[#38BDF8] whitespace-nowrap">
                {Math.round(run.telemetry.checkpointMs)}ms
              </span>
            )}
          </div>
        </div>

        {/* Middle-Left SVG Bezier Fan-Out Curves */}
        <div className="hidden h-[126px] w-full lg:block">
          <svg
            viewBox="0 0 120 126"
            fill="none"
            preserveAspectRatio="none"
            className="h-full w-full"
            aria-hidden="true"
          >
            {branches.slice(0, 3).map((branch, idx) => {
              const targetY = idx === 0 ? 21 : idx === 1 ? 63 : 105;
              const stroke = getEdgeColor(branch.status);
              const active = isActiveStatus(branch.status);
              const d = `M 0 63 C 48 63, 66 ${targetY}, 120 ${targetY}`;
              return (
                <g key={branch.id}>
                  <path
                    d={d}
                    stroke={stroke}
                    strokeWidth={branch.status === "winner" ? 1.8 : 1.35}
                    strokeOpacity={branch.status === "queued" ? 0.45 : 0.9}
                    className={active ? "animate-pf-dash" : ""}
                  />
                  <circle cx={118} cy={targetY} r={2.5} fill={stroke} />
                </g>
              );
            })}
            <circle
              cx={2}
              cy={63}
              r={2.5}
              fill={run ? "#38BDF8" : "#52525B"}
            />
          </svg>
        </div>

        {/* Middle-Right: 3 Clickable CoW Branch Nodes */}
        <div className="flex min-w-0 flex-col gap-2">
          {branches.slice(0, 3).map((branch) => {
            const selected = selectedBranchId === branch.id;
            const statusInfo = getStatusText(branch);
            const hasDiffInfo =
              branch.posixMutationCount > 0 || branch.gitTrackedFiles.length > 0;

            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => onSelectBranch(branch.id)}
                className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-[6px] border px-2.5 py-2 xl:px-3 text-left transition-colors cursor-pointer ${getRowBorderClass(
                  branch.status,
                  selected
                )}`}
              >
                <div className="flex items-center gap-2 min-w-[132px] xl:min-w-[144px]">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${getDotClass(
                      branch.status
                    )}`}
                  />
                  <span className="font-mono text-[12px] font-medium text-[#FAFAFA] whitespace-nowrap">
                    {branch.id}
                  </span>
                </div>

                <span
                  className={`font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${statusInfo.colorClass}`}
                >
                  {statusInfo.label}
                </span>

                <div className="hidden items-center gap-1.5 xl:gap-2 font-mono text-[11px] text-[#A1A1AA] tabular-nums sm:flex whitespace-nowrap">
                  <span>
                    {hasDiffInfo
                      ? `${branch.posixMutationCount} POSIX · ${branch.gitTrackedFiles.length} git`
                      : branch.status === "queued"
                        ? "awaiting fork"
                        : "pending diff"}
                  </span>
                  {branch.forkMs != null && (
                    <span className="rounded-[4px] border border-[#27272A] bg-[#09090B] px-1.5 py-0.5 text-[10px] text-[#71717A]">
                      {Math.round(branch.forkMs)}ms
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Terminal Artifact / Verdict Node */}
        <div className="flex min-w-0 flex-col justify-center lg:col-span-3 xl:col-span-1">
          {!run ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-dashed border-[#27272A] bg-[#141418] px-3 py-2.5 font-mono text-[11px] text-[#71717A]">
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              <span>Ready to fork 3 branches</span>
            </div>
          ) : run.status === "running" ? (
            <div className="flex items-center gap-2 rounded-[6px] border border-[#38BDF8]/35 bg-[#38BDF8]/[0.07] px-3 py-2.5 font-mono text-[11px] text-[#38BDF8]">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span>
                {run.mode === "archil-cloud"
                  ? "Running 3 CoW forks…"
                  : "Running 3 local forks…"}
              </span>
            </div>
          ) : run.status === "promoted" && winner ? (
            <button
              type="button"
              onClick={() => onInspectDiff(winner.id)}
              className="flex flex-col items-start gap-0.5 xl:flex-row xl:items-center xl:justify-between xl:gap-2 rounded-[6px] border border-[#10B981]/40 bg-[#10B981]/[0.08] px-3 py-2.5 text-left font-mono text-[11px] text-[#10B981] hover:bg-[#10B981]/[0.14] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <Check className="h-3.5 w-3.5 shrink-0" />
                verified.patch ready
              </span>
              <span className="pl-5 xl:pl-0 text-[10px] text-[#A1A1AA] tabular-nums whitespace-nowrap">
                ({formatPatchSize(winner.unifiedPatch)})
              </span>
            </button>
          ) : run.status === "quarantined" ? (
            <button
              type="button"
              onClick={() =>
                onInspectDiff(quarantinedBranch?.id ?? branches[0].id)
              }
              className="flex items-center gap-2 rounded-[6px] border border-[#FF3B30]/45 bg-[#FF3B30]/[0.08] px-3 py-2.5 text-left font-mono text-[11px] leading-snug text-[#FF3B30] hover:bg-[#FF3B30]/[0.14] transition-colors cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Quarantine Sealed · Open Diff</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-[6px] border border-[#FF3B30]/35 bg-[#FF3B30]/[0.06] px-3 py-2.5 font-mono text-[11px] text-[#FF3B30]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>No branch passed gates</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
