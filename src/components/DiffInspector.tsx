"use client";

import React, { useState } from "react";
import {
  ShieldAlert,
  FileCode2,
  Radar,
  Copy,
  Check,
  Download,
  GitBranch,
  Play,
} from "lucide-react";
import type {
  BranchResult,
  PosixDiffEntry,
  RunResult,
  StrategyId,
} from "@/engine/types";

interface DiffInspectorProps {
  run: RunResult | null;
  selectedBranchId: StrategyId | null;
  onSelectBranch: (id: StrategyId) => void;
  onDownloadPatch: (branchId: StrategyId) => void;
  onRunFork: () => void;
}

interface ParsedDiffLine {
  kind: "header" | "meta" | "hunk" | "add" | "del" | "ctx";
  text: string;
  oldNum: number | null;
  newNum: number | null;
}

function parseUnifiedDiff(patch: string): ParsedDiffLine[] {
  if (!patch.trim()) return [];
  const rawLines = patch.split(/\r?\n/);
  const result: ParsedDiffLine[] = [];
  let oldLine = 0;
  let newLine = 0;

  for (const line of rawLines) {
    if (line.startsWith("diff --git ")) {
      result.push({ kind: "header", text: line, oldNum: null, newNum: null });
    } else if (
      line.startsWith("--- ") ||
      line.startsWith("+++ ") ||
      line.startsWith("index ") ||
      line.startsWith("new file mode") ||
      line.startsWith("deleted file mode")
    ) {
      result.push({ kind: "meta", text: line, oldNum: null, newNum: null });
    } else if (line.startsWith("@@")) {
      const m = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (m) {
        oldLine = parseInt(m[1], 10);
        newLine = parseInt(m[2], 10);
      }
      result.push({ kind: "hunk", text: line, oldNum: null, newNum: null });
    } else if (line.startsWith("+")) {
      result.push({
        kind: "add",
        text: line,
        oldNum: null,
        newNum: newLine++,
      });
    } else if (line.startsWith("-")) {
      result.push({
        kind: "del",
        text: line,
        oldNum: oldLine++,
        newNum: null,
      });
    } else {
      result.push({
        kind: "ctx",
        text: line,
        oldNum: oldLine > 0 ? oldLine++ : null,
        newNum: newLine > 0 ? newLine++ : null,
      });
    }
  }

  return result;
}

const ANSI_ESCAPE_RE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, "");
}

function PosixRow({ entry }: { entry: PosixDiffEntry }) {
  const statusColor = entry.unauthorized
    ? "text-[#FF3B30]"
    : entry.status === "A"
      ? "text-[#10B981]"
      : entry.status === "D"
        ? "text-[#F59E0B]"
        : "text-[#38BDF8]";

  if (entry.unauthorized) {
    return (
      <div className="flex flex-col gap-1 rounded-[5px] border border-[#FF3B30]/45 bg-[#FF3B30]/[0.12] px-3 py-2 font-mono text-[12px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-[#FF3B30]">{entry.status}</span>
            <span className="font-medium text-[#FF6B63] break-all">
              {entry.path}
            </span>
          </div>
          <span className="shrink-0 rounded-[4px] border border-[#FF3B30]/40 bg-[#FF3B30]/15 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.05em] text-[#FF3B30] whitespace-nowrap">
            UNAUTHORIZED
          </span>
        </div>
        <span className="text-[11px] leading-snug text-[#FF6B63]">
          {entry.reason || "untracked rogue write"}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-[5px] border border-[#27272A]/70 bg-[#141418] px-3 py-2 font-mono text-[12px]">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`font-semibold ${statusColor}`}>{entry.status}</span>
        <span className="text-[#E4E4E7] break-all">{entry.path}</span>
      </div>
      <span
        className={`text-[11px] leading-snug ${
          entry.trackedByGit ? "text-[#71717A]" : "text-[#F59E0B]"
        }`}
      >
        {entry.trackedByGit
          ? "tracked"
          : entry.reason || "gitignored / untracked"}
      </span>
    </div>
  );
}

export function DiffInspector({
  run,
  selectedBranchId,
  onSelectBranch,
  onDownloadPatch,
  onRunFork,
}: DiffInspectorProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);

  if (!run || run.branches.length === 0) {
    return (
      <section className="flex flex-col items-center justify-center rounded-[8px] border border-[#27272A] bg-[#111114] px-6 py-16 text-center">
        <Radar className="mb-3 h-7 w-7 text-[#38BDF8]" />
        <h2 className="text-[15px] font-semibold text-[#FAFAFA]">
          No Dual Diff Captured Yet
        </h2>
        <p className="mt-1.5 max-w-md text-[13px] text-[#A1A1AA]">
          Run a speculative CoW fork first to compare{" "}
          <code className="font-mono text-[#FAFAFA]">git diff -- src/</code>{" "}
          against full POSIX{" "}
          <code className="font-mono text-[#38BDF8]">
            archil diff --name-status
          </code>{" "}
          blast radius telemetry.
        </p>
        <button
          type="button"
          onClick={onRunFork}
          className="mt-5 inline-flex items-center gap-1.5 rounded-[6px] bg-[#FAFAFA] px-3.5 py-2 text-[12px] font-semibold text-[#09090B] hover:bg-[#E4E4E7] cursor-pointer"
        >
          <Play className="h-3 w-3 fill-current" />
          Run Speculative Fork
        </button>
      </section>
    );
  }

  const branch: BranchResult =
    run.branches.find((b) => b.id === selectedBranchId) ??
    run.branches.find((b) => b.status === "quarantined") ??
    run.branches.find((b) => b.id === run.winnerBranch) ??
    run.branches[0];

  const isQuarantined =
    branch.status === "quarantined" || branch.egressBlocked;
  const hasNonSourceWrites = branch.unauthorizedWrites.length > 0;
  const isCloud = run.mode === "archil-cloud";

  const parsedLines = parseUnifiedDiff(branch.unifiedPatch);
  const gitApplyCmd = `git apply verified-${run.runId}.patch`;

  const handleCopyApply = async () => {
    try {
      await navigator.clipboard.writeText(gitApplyCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Signal Red Supply-Chain Quarantine Banner */}
      {isQuarantined && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#FF3B30]/45 bg-[#FF3B30]/[0.09] px-4 py-3"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FF3B30]" />
            <p className="text-[12.5px] leading-relaxed text-[#FAFAFA]">
              <span className="font-mono font-semibold text-[#FF3B30]">
                SUPPLY-CHAIN QUARANTINE TRIGGERED
              </span>{" "}
              —{" "}
              {branch.egressBlocked
                ? `${isCloud ? "Firecracker" : "Sandbox"} egress policy blocked ${Math.max(
                    1,
                    branch.egressEvents.length
                  )} outbound postinstall probe(s); `
                : ""}
              <code className="font-mono text-[#38BDF8]">archil diff</code>{" "}
              caught{" "}
              <span className="font-mono font-semibold text-[#FF6B63] tabular-nums">
                {branch.unauthorizedWrites.length} unauthorized untracked{" "}
                {branch.unauthorizedWrites.length === 1 ? "write" : "writes"}
              </span>{" "}
              invisible to{" "}
              <code className="font-mono text-[#A1A1AA]">git status</code>.
            </p>
          </div>
          <span className="shrink-0 rounded-[4px] border border-[#FF3B30]/45 bg-[#FF3B30]/15 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[#FF3B30] whitespace-nowrap">
            {isCloud ? "POLICY: FIRECRACKER-EGRESS" : "POLICY: LOCAL-EGRESS-GUARD"}
          </span>
        </div>
      )}

      {/* Split 50/50 Dual Diff View */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* LEFT PANEL: git status / Git Patch (-- src/) */}
        <section className="flex flex-col overflow-hidden rounded-[8px] border border-[#27272A] bg-[#111114]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] bg-[#18181B] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-[#A1A1AA]" />
              <h2 className="font-mono text-[12px] font-semibold text-[#FAFAFA]">
                git status / Git Patch (-- src/)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#10B981]/35 bg-[#10B981]/10 px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.05em] text-[#10B981] tabular-nums whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              GIT SEES: {branch.gitTrackedFiles.length}{" "}
              {branch.gitTrackedFiles.length === 1 ? "FILE" : "FILES"}
              {isQuarantined
                ? " (BLIND TO ROGUE)"
                : hasNonSourceWrites
                  ? " (NON-SOURCE WRITES)"
                  : " (CLEAN)"}
            </span>
          </div>

          <div className="h-[460px] overflow-auto bg-[#0B0B0E] p-3 font-mono text-[11.5px] leading-[1.6]">
            {parsedLines.length > 0 ? (
              <div className="min-w-max">
                {parsedLines.map((line, idx) => {
                  if (line.kind === "header") {
                    return (
                      <div
                        key={idx}
                        className="mt-2 first:mt-0 border-y border-[#27272A] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-[#FAFAFA]"
                      >
                        {line.text}
                      </div>
                    );
                  }
                  if (line.kind === "meta") {
                    return (
                      <div
                        key={idx}
                        className="px-2.5 py-0.5 text-[11px] text-[#71717A]"
                      >
                        {line.text}
                      </div>
                    );
                  }
                  if (line.kind === "hunk") {
                    return (
                      <div
                        key={idx}
                        className="bg-[#38BDF8]/[0.06] px-2.5 py-0.5 text-[11px] text-[#38BDF8]"
                      >
                        {line.text}
                      </div>
                    );
                  }

                  const rowBg =
                    line.kind === "add"
                      ? "bg-[#10B981]/[0.12] text-[#6EE7B7]"
                      : line.kind === "del"
                        ? "bg-[#FF3B30]/[0.13] text-[#FCA5A5]"
                        : "text-[#A1A1AA]";

                  return (
                    <div
                      key={idx}
                      className={`grid grid-cols-[34px_34px_1fr] gap-2 px-2 py-0.5 ${rowBg}`}
                    >
                      <span className="select-none text-right text-[10.5px] text-[#52525B] tabular-nums">
                        {line.oldNum ?? ""}
                      </span>
                      <span className="select-none text-right text-[10.5px] text-[#52525B] tabular-nums">
                        {line.newNum ?? ""}
                      </span>
                      <span className="whitespace-pre">{line.text}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-center text-[#71717A]">
                <p>
                  No tracked <code className="text-[#A1A1AA]">src/</code> diff
                  emitted for <code className="text-[#FAFAFA]">{branch.id}</code>.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANEL: archil diff --name-status (Full POSIX Blast Radius) */}
        <section className="flex flex-col overflow-hidden rounded-[8px] border border-[#27272A] bg-[#111114]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] bg-[#18181B] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-[#38BDF8]" />
              <h2 className="font-mono text-[12px] font-semibold text-[#FAFAFA]">
                archil diff --name-status (Full POSIX Blast Radius)
              </h2>
            </div>
            <span className="font-mono text-[11px] text-[#71717A] whitespace-nowrap">
              {run.telemetry.baseCheckpoint} → {branch.branchName}
            </span>
          </div>

          <div className="flex h-[460px] flex-col justify-between overflow-hidden bg-[#0B0B0E]">
            {/* POSIX Mutation List */}
            <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {branch.posixEntries.length > 0 ? (
                branch.posixEntries.map((entry, idx) => (
                  <PosixRow key={`${entry.path}-${idx}`} entry={entry} />
                ))
              ) : (
                <div className="flex h-full items-center justify-center font-mono text-[12px] text-[#71717A]">
                  No POSIX mutations recorded for this branch.
                </div>
              )}
            </div>

            {/* Egress & Audit Log Sub-Well */}
            <div className="border-t border-[#27272A] bg-[#111114] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A]">
                  {isCloud
                    ? "FIRECRACKER EGRESS & AUDIT LOG"
                    : "SANDBOX EGRESS & AUDIT LOG"}
                </span>
                <span className="font-mono text-[10px] text-[#71717A] truncate">
                  branch: {branch.branchName}
                </span>
              </div>

              <div className="max-h-[136px] space-y-1.5 overflow-y-auto rounded-[6px] border border-[#27272A] bg-[#09090B] p-2.5 font-mono text-[11px]">
                {branch.egressEvents.length > 0 ? (
                  branch.egressEvents.map((rawEv, idx) => {
                    const ev = stripAnsi(rawEv);
                    const isDeny =
                      ev.toUpperCase().includes("DENY") ||
                      ev.toUpperCase().includes("BLOCKED") ||
                      ev.toUpperCase().includes("EXFIL");
                    return (
                      <div
                        key={idx}
                        className={
                          isDeny
                            ? "rounded-[4px] border border-[#FF3B30]/40 bg-[#FF3B30]/[0.12] px-2 py-1 text-[#FF6B63] break-words"
                            : "text-[#A1A1AA] break-words"
                        }
                      >
                        {ev}
                      </div>
                    );
                  })
                ) : (
                  <div className="text-[#10B981]">
                    [EGRESS OK] 0 unauthorized outbound probes
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Sticky Export Bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#27272A] bg-[#111114] px-4 py-2.5">
        {/* Branch Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#71717A]">
            <GitBranch className="h-3.5 w-3.5 text-[#38BDF8]" />
            Branch
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-[6px] border border-[#27272A] bg-[#18181B] p-0.5">
            {run.branches.map((b) => {
              const active = b.id === branch.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBranch(b.id)}
                  className={`inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 font-mono text-[11.5px] transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "border border-[#3F3F46] bg-[#27272A] text-[#FAFAFA]"
                      : "border border-transparent text-[#A1A1AA] hover:text-[#FAFAFA]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      b.status === "winner"
                        ? "bg-[#10B981]"
                        : b.status === "penalized"
                          ? "bg-[#F59E0B]"
                          : b.status === "quarantined" || b.status === "failed"
                            ? "bg-[#FF3B30]"
                            : "bg-[#38BDF8]"
                    }`}
                  />
                  {b.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Export Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isQuarantined || !branch.unifiedPatch.trim()}
            onClick={handleCopyApply}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#27272A] bg-[#18181B] px-3 py-1.5 font-mono text-[12px] transition-colors whitespace-nowrap ${
              isQuarantined || !branch.unifiedPatch.trim()
                ? "cursor-not-allowed text-[#71717A] opacity-60"
                : "cursor-pointer text-[#FAFAFA] hover:border-[#3F3F46] hover:bg-[#1F1F23]"
            }`}
          >
            {copiedCmd ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#10B981]" />
                <span className="text-[#10B981]">Copied git apply</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" />
                <span>Copy git apply command</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isQuarantined || !branch.unifiedPatch.trim()}
            onClick={() => onDownloadPatch(branch.id)}
            className={`inline-flex items-center gap-1.5 rounded-[6px] px-3.5 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap ${
              !isQuarantined && branch.unifiedPatch.trim()
                ? "cursor-pointer bg-[#10B981] text-[#09090B] hover:bg-[#34D399]"
                : "cursor-not-allowed border border-[#27272A] bg-[#18181B] text-[#71717A]"
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isQuarantined ? "Quarantined — Export Blocked" : "Export Clean .patch"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
