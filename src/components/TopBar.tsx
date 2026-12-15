"use client";

import React from "react";
import {
  GitFork,
  Play,
  Loader2,
  ShieldAlert,
  Cloud,
  Laptop,
  X,
} from "lucide-react";
import type {
  HealthResponse,
  ScenarioDefinition,
  ScenarioId,
} from "@/engine/types";

export type ActiveView = "mission-control" | "diff-inspector" | "audit-ledger";

interface TopBarProps {
  health: HealthResponse | null;
  scenarios: ScenarioDefinition[];
  selectedScenarioId: ScenarioId;
  onSelectScenario: (id: ScenarioId) => void;
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  isRunning: boolean;
  onRunFork: () => void;
  customRepoUrl: string;
  onCustomRepoUrlChange: (value: string) => void;
  customTargetPackage: string;
  onCustomTargetPackageChange: (value: string) => void;
  hasQuarantineAlert: boolean;
}

const FALLBACK_SCENARIOS: Array<{
  id: ScenarioId;
  compactLabel: string;
  shortLabel: string;
  fullLabel: string;
}> = [
  {
    id: "acme-billing-api",
    compactLabel: "acme-billing-api",
    shortLabel: "acme-billing-api",
    fullLabel: "acme-billing-api (Upgrade Race)",
  },
  {
    id: "webhook-worker",
    compactLabel: "webhook-worker",
    shortLabel: "webhook-worker",
    fullLabel: "webhook-worker (CVE Quarantine)",
  },
  {
    id: "custom",
    compactLabel: "Custom",
    shortLabel: "Custom Repo",
    fullLabel: "Custom Repo",
  },
];

export function TopBar({
  health,
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  activeView,
  onChangeView,
  isRunning,
  onRunFork,
  customRepoUrl,
  onCustomRepoUrlChange,
  customTargetPackage,
  onCustomTargetPackageChange,
  hasQuarantineAlert,
}: TopBarProps) {
  const isCloud = health?.mode === "archil-cloud";
  const isRehearsal = health?.mode === "local-rehearsal";

  const scenarioOptions = FALLBACK_SCENARIOS.map((fallback) => {
    const matched = scenarios.find((s) => s.id === fallback.id);
    if (!matched) return fallback;
    if (matched.id === "custom") {
      return {
        id: matched.id,
        compactLabel: "Custom",
        shortLabel: "Custom Repo",
        fullLabel: "Custom Repo",
      };
    }
    return {
      id: matched.id,
      compactLabel: matched.id,
      shortLabel: matched.id,
      fullLabel: matched.title || fallback.fullLabel,
    };
  });

  const navTabs: Array<{ id: ActiveView; label: string; alert?: boolean }> = [
    { id: "mission-control", label: "Mission Control" },
    {
      id: "diff-inspector",
      label: "Diff Inspector",
      alert: hasQuarantineAlert,
    },
    { id: "audit-ledger", label: "SQLite Ledger" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#27272A] bg-[#09090B]">
      <div className="mx-auto flex h-[52px] max-w-[1440px] items-center justify-between gap-1.5 xl:gap-2 px-4 xl:px-6">
        {/* Left: Brand + Mode Badge */}
        <div className="flex shrink-0 items-center gap-1.5 xl:gap-2.5">
          <button
            type="button"
            onClick={() => onChangeView("mission-control")}
            className="flex items-center gap-1.5 xl:gap-2 text-left focus:outline-none cursor-pointer"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-[5px] border border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8]">
              <GitFork className="h-3.5 w-3.5" />
            </span>
            <span className="text-[14px] xl:text-[15px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
              PatchFork
            </span>
          </button>

          {health ? (
            isCloud ? (
              <span
                title={`Connected to Archil Cloud (${health.archilRegion}) · disk@${health.sdkVersions.disk}`}
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-1.5 py-0.5 xl:px-2 font-mono text-[9.5px] xl:text-[10px] font-medium uppercase tracking-[0.04em] xl:tracking-[0.05em] text-[#38BDF8] whitespace-nowrap"
              >
                <Cloud className="h-3 w-3 shrink-0" />
                ARCHIL CLOUD
              </span>
            ) : (
              <span
                title="Running real local fixture engine (vitest + tsc + POSIX diff). Set ARCHIL_API_KEY for Archil Cloud."
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-1.5 py-0.5 xl:px-2 font-mono text-[9.5px] xl:text-[10px] font-medium uppercase tracking-[0.04em] xl:tracking-[0.05em] text-[#F59E0B] whitespace-nowrap"
              >
                <Laptop className="h-3 w-3 shrink-0" />
                LOCAL REHEARSAL
              </span>
            )
          ) : (
            <span className="inline-flex items-center rounded-[4px] border border-[#27272A] bg-[#18181B] px-1.5 py-0.5 xl:px-2 font-mono text-[9.5px] xl:text-[10px] font-medium uppercase tracking-[0.04em] text-[#71717A] whitespace-nowrap">
              CHECKING…
            </span>
          )}
        </div>

        {/* Center-Left: Scenario Switcher */}
        <div
          role="tablist"
          aria-label="Remediation Scenarios"
          className="hidden items-center gap-0.5 rounded-[6px] border border-[#27272A] bg-[#111114] p-0.5 lg:flex xl:gap-1"
        >
          {scenarioOptions.map((item) => {
            const active = selectedScenarioId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={isRunning}
                onClick={() => onSelectScenario(item.id)}
                className={`rounded-[4px] px-1.5 py-1 xl:px-2.5 text-[11px] xl:text-[12px] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "border border-[#3F3F46] bg-[#1F1F23] text-[#FAFAFA]"
                    : "border border-transparent text-[#A1A1AA] hover:text-[#FAFAFA]"
                } ${isRunning ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
              >
                <span className="xl:hidden">{item.compactLabel}</span>
                <span className="hidden xl:inline min-[1380px]:hidden">
                  {item.shortLabel}
                </span>
                <span className="hidden min-[1380px]:inline">
                  {item.fullLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Center-Right: Top-Level Views */}
        <nav
          aria-label="Workspace Views"
          className="flex shrink-0 items-center gap-0.5 xl:gap-1"
        >
          {navTabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeView(tab.id)}
                className={`relative flex h-[52px] items-center gap-1 px-1.5 xl:px-2.5 text-[11px] xl:text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? "text-[#FAFAFA]"
                    : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                <span>{tab.label}</span>
                {tab.alert && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#FF3B30]"
                    aria-label="Quarantine alert active"
                  />
                )}
                {active && (
                  <span className="absolute right-1.5 bottom-0 left-1.5 h-[2px] bg-[#38BDF8]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Primary Run CTA */}
        <button
          type="button"
          onClick={onRunFork}
          disabled={isRunning}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-[6px] px-2 py-1.5 xl:px-3 text-[11px] xl:text-[12px] font-semibold whitespace-nowrap transition-colors ${
            isRunning
              ? "cursor-wait border border-[#38BDF8]/40 bg-[#38BDF8]/15 text-[#38BDF8]"
              : "cursor-pointer bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7]"
          }`}
        >
          {isRunning ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{isCloud ? "Forking 3× CoW…" : "Running 3× Forks…"}</span>
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" />
              <span>Run Speculative Fork</span>
            </>
          )}
        </button>
      </div>

      {/* Mobile / Tablet Scenario Bar */}
      <div className="flex items-center gap-1 border-t border-[#27272A] bg-[#111114] px-4 py-1.5 lg:hidden overflow-x-auto">
        {scenarioOptions.map((item) => {
          const active = selectedScenarioId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={isRunning}
              onClick={() => onSelectScenario(item.id)}
              className={`rounded-[4px] px-2.5 py-1 text-[12px] font-medium whitespace-nowrap ${
                active
                  ? "border border-[#3F3F46] bg-[#1F1F23] text-[#FAFAFA]"
                  : "text-[#A1A1AA]"
              }`}
            >
              {item.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Honest Local Rehearsal Disclosure Ribbon */}
      {isRehearsal && (
        <div className="border-t border-[#F59E0B]/25 bg-[#F59E0B]/[0.06]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-1 text-[11px] xl:px-6">
            <div className="flex items-center gap-2 font-mono text-[#F59E0B]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>
                LOCAL REHEARSAL MODE — Running real local fixture suite (
                <code className="text-[#FAFAFA]">tsc</code> +{" "}
                <code className="text-[#FAFAFA]">vitest</code> + POSIX snapshot
                diff). Set{" "}
                <code className="text-[#FAFAFA]">ARCHIL_API_KEY</code> for live
                Archil Cloud Firecracker &amp; CoW disks.
              </span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#A1A1AA]">
              SDK disk@{health?.sdkVersions.disk ?? "1.20.0"}
            </span>
          </div>
        </div>
      )}

      {/* Custom Repo Inline Config Bar */}
      {selectedScenarioId === "custom" && (
        <div className="border-t border-[#27272A] bg-[#111114]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-2.5 xl:px-6">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[#38BDF8] whitespace-nowrap">
              CUSTOM REPO TARGET
            </span>
            <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
              <label className="flex flex-1 items-center gap-2 min-w-[240px]">
                <span className="font-mono text-[11px] text-[#71717A] whitespace-nowrap">
                  REPO URL
                </span>
                <input
                  type="text"
                  value={customRepoUrl}
                  onChange={(e) => onCustomRepoUrlChange(e.target.value)}
                  placeholder="https://github.com/org/repo (or local path)"
                  disabled={isRunning}
                  className="w-full rounded-[6px] border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[12px] text-[#FAFAFA] placeholder:text-[#71717A] focus:border-[#38BDF8] focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 w-full sm:w-[240px]">
                <span className="font-mono text-[11px] text-[#71717A] whitespace-nowrap">
                  PACKAGE
                </span>
                <input
                  type="text"
                  value={customTargetPackage}
                  onChange={(e) => onCustomTargetPackageChange(e.target.value)}
                  placeholder="e.g. stripe@14.2.0"
                  disabled={isRunning}
                  className="w-full rounded-[6px] border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[12px] text-[#FAFAFA] placeholder:text-[#71717A] focus:border-[#38BDF8] focus:outline-none"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() => onSelectScenario("acme-billing-api")}
              disabled={isRunning}
              title="Close custom repo bar"
              className="rounded-[4px] border border-[#27272A] bg-[#18181B] p-1 text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
