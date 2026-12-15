"use client";

import React from "react";
import type { ExecutionMode, TelemetryMetrics } from "@/engine/types";

interface TelemetryStripProps {
  telemetry: TelemetryMetrics | null;
  mode?: ExecutionMode;
  isRunning: boolean;
}

function formatMs(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `${Math.round(val)}ms`;
}

function formatCopied(bytes: number | undefined): string {
  if (bytes === undefined || bytes === 0) return "0 MB copied";
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TelemetryStrip({
  telemetry,
  mode,
  isRunning,
}: TelemetryStripProps) {
  const hasDisk = Boolean(telemetry?.diskId);
  const diskLabel = hasDisk ? telemetry!.diskId : "awaiting run";

  return (
    <section
      aria-label="Archil Telemetry Strip"
      className="border-b border-[#27272A] bg-[#111114]"
    >
      <div className="mx-auto grid max-w-[1440px] grid-cols-2 divide-y divide-[#27272A] sm:grid-cols-3 lg:grid-cols-[1.35fr_0.75fr_0.9fr_1.15fr_0.85fr] lg:divide-x lg:divide-y-0 px-4 xl:px-6">
        {/* Cell 1: DISK */}
        <div className="flex min-w-0 h-[50px] xl:h-[48px] flex-col justify-center gap-0.5 pr-3 xl:flex-row xl:items-center xl:justify-between xl:gap-2 lg:pl-0">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A] whitespace-nowrap">
            DISK
          </span>
          <div className="flex items-center gap-1.5 min-w-0">
            {isRunning && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#38BDF8] animate-pf-pulse" />
            )}
            <span
              title={
                hasDisk
                  ? `${telemetry!.diskId} (${telemetry!.region})`
                  : "No active disk yet"
              }
              className={`min-w-0 truncate font-mono text-[12px] font-medium tabular-nums ${
                hasDisk
                  ? mode === "archil-cloud"
                    ? "text-[#FAFAFA]"
                    : "text-[#E4E4E7]"
                  : "text-[#71717A]"
              }`}
            >
              {diskLabel}
            </span>
          </div>
        </div>

        {/* Cell 2: CHECKPOINT */}
        <div className="flex min-w-0 h-[50px] xl:h-[48px] flex-col justify-center gap-0.5 px-3 xl:flex-row xl:items-center xl:justify-between xl:gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A] whitespace-nowrap">
            CHECKPOINT
          </span>
          <span
            className={`font-mono text-[12.5px] xl:text-[13px] font-medium tabular-nums whitespace-nowrap ${
              telemetry?.checkpointMs != null
                ? "text-[#38BDF8]"
                : "text-[#71717A]"
            }`}
          >
            {formatMs(telemetry?.checkpointMs)}
          </span>
        </div>

        {/* Cell 3: DISK.GREP */}
        <div className="flex min-w-0 h-[50px] xl:h-[48px] flex-col justify-center gap-0.5 px-3 xl:flex-row xl:items-center xl:justify-between xl:gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A] whitespace-nowrap">
            DISK.GREP
          </span>
          <span className="font-mono text-[12px] font-medium tabular-nums whitespace-nowrap">
            {telemetry?.grepMs != null ? (
              <>
                <span className="text-[#FAFAFA]">
                  {formatMs(telemetry.grepMs)}
                </span>{" "}
                <span className="text-[#A1A1AA]">
                  ({telemetry.grepHits} hits)
                </span>
              </>
            ) : (
              <span className="text-[#71717A]">—</span>
            )}
          </span>
        </div>

        {/* Cell 4: 3x COW FORK */}
        <div className="flex min-w-0 h-[50px] xl:h-[48px] flex-col justify-center gap-0.5 px-3 xl:flex-row xl:items-center xl:justify-between xl:gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A] whitespace-nowrap">
            3× COW FORK
          </span>
          <span className="font-mono text-[12px] font-medium tabular-nums whitespace-nowrap">
            {telemetry?.forkMs != null ? (
              <>
                <span className="text-[#10B981]">
                  {formatMs(telemetry.forkMs)}
                </span>{" "}
                <span className="text-[#A1A1AA]">
                  ({formatCopied(telemetry.copiedBytes)})
                </span>
              </>
            ) : (
              <span className="text-[#71717A]">—</span>
            )}
          </span>
        </div>

        {/* Cell 5: ARCHIL DIFF */}
        <div className="flex min-w-0 h-[50px] xl:h-[48px] flex-col justify-center gap-0.5 pl-3 lg:pr-0 xl:flex-row xl:items-center xl:justify-between xl:gap-2">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#71717A] whitespace-nowrap">
            ARCHIL DIFF
          </span>
          <span
            className={`font-mono text-[12.5px] xl:text-[13px] font-medium tabular-nums whitespace-nowrap ${
              telemetry?.diffMs != null ? "text-[#FAFAFA]" : "text-[#71717A]"
            }`}
          >
            {formatMs(telemetry?.diffMs)}
          </span>
        </div>
      </div>
    </section>
  );
}
