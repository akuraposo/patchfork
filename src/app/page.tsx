"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ShieldAlert, FileDiff, X } from "lucide-react";
import type {
  CreateRunRequest,
  HealthResponse,
  RunEvent,
  RunResult,
  RunSummary,
  ScenarioDefinition,
  ScenarioId,
  StrategyId,
} from "@/engine/types";
import { TopBar, type ActiveView } from "@/components/TopBar";
import { TelemetryStrip } from "@/components/TelemetryStrip";
import { BranchGraph } from "@/components/BranchGraph";
import { BranchLanes } from "@/components/BranchLanes";
import { DiffInspector } from "@/components/DiffInspector";
import { AuditLedger } from "@/components/AuditLedger";

export default function PatchForkStudioPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioDefinition[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] =
    useState<ScenarioId>("acme-billing-api");
  const [activeView, setActiveView] = useState<ActiveView>("mission-control");

  const [customRepoUrl, setCustomRepoUrl] = useState("");
  const [customTargetPackage, setCustomTargetPackage] = useState("");

  const [ledgerRuns, setLedgerRuns] = useState<RunSummary[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const [activeRun, setActiveRun] = useState<RunResult | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<StrategyId | null>(
    null
  );
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const completedRunRef = useRef<boolean>(false);

  const closeStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const pickDefaultBranch = useCallback((run: RunResult): StrategyId | null => {
    if (run.winnerBranch) return run.winnerBranch;
    const quarantined = run.branches.find((b) => b.status === "quarantined");
    if (quarantined) return quarantined.id;
    return run.branches[0]?.id ?? null;
  }, []);

  const fetchRunDetail = useCallback(
    async (runId: string): Promise<RunResult | null> => {
      try {
        const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return null;
        const data = (await res.json()) as RunResult;
        return data;
      } catch {
        return null;
      }
    },
    []
  );

  const refreshLedger = useCallback(async (): Promise<RunSummary[]> => {
    setLoadingLedger(true);
    try {
      const res = await fetch("/api/runs", { cache: "no-store" });
      if (!res.ok) return [];
      const data = (await res.json()) as RunSummary[] | { runs?: RunSummary[] };
      const list = Array.isArray(data) ? data : data.runs ?? [];
      setLedgerRuns(list);
      return list;
    } catch {
      return [];
    } finally {
      setLoadingLedger(false);
    }
  }, []);

  // Initial hydration from real API routes
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const [healthRes, scenariosRes, runs] = await Promise.all([
        fetch("/api/health", { cache: "no-store" })
          .then((r) => (r.ok ? (r.json() as Promise<HealthResponse>) : null))
          .catch(() => null),
        fetch("/api/scenarios", { cache: "no-store" })
          .then((r) =>
            r.ok
              ? (r.json() as Promise<
                  ScenarioDefinition[] | { scenarios?: ScenarioDefinition[] }
                >)
              : null
          )
          .catch(() => null),
        refreshLedger(),
      ]);

      if (cancelled) return;

      if (healthRes) setHealth(healthRes);
      if (scenariosRes) {
        const list = Array.isArray(scenariosRes)
          ? scenariosRes
          : scenariosRes.scenarios ?? [];
        setScenarios(list);
      }

      if (runs.length > 0) {
        const latest = await fetchRunDetail(runs[0].runId);
        if (!cancelled && latest) {
          setActiveRun(latest);
          setSelectedScenarioId(latest.scenarioId);
          setSelectedBranchId(pickDefaultBranch(latest));
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
      closeStream();
    };
  }, [closeStream, fetchRunDetail, pickDefaultBranch, refreshLedger]);

  // Switch scenario pill: auto-load latest persisted run for that scenario if available
  const handleSelectScenario = useCallback(
    async (id: ScenarioId) => {
      if (isRunning) return;
      setSelectedScenarioId(id);
      setErrorMessage(null);

      if (activeRun && activeRun.scenarioId === id) return;

      const matching = ledgerRuns.find((r) => r.scenarioId === id);
      if (matching) {
        const detail = await fetchRunDetail(matching.runId);
        if (detail) {
          setActiveRun(detail);
          setSelectedBranchId(pickDefaultBranch(detail));
          return;
        }
      }

      setActiveRun(null);
      setSelectedBranchId(null);
    },
    [activeRun, fetchRunDetail, isRunning, ledgerRuns, pickDefaultBranch]
  );

  // Start a real live speculative CoW fork run & connect SSE stream
  const handleRunFork = useCallback(async () => {
    if (isRunning) return;
    closeStream();
    setErrorMessage(null);

    if (selectedScenarioId === "custom" && !customRepoUrl.trim()) {
      setErrorMessage(
        "Enter a public Git repository URL (GitHub, GitLab, or Bitbucket) in the Custom Repo bar before running."
      );
      return;
    }

    setIsRunning(true);
    completedRunRef.current = false;

    if (activeView === "audit-ledger") {
      setActiveView("mission-control");
    }

    const payload: CreateRunRequest = {
      scenarioId: selectedScenarioId,
      ...(selectedScenarioId === "custom" && customRepoUrl.trim()
        ? { customRepoUrl: customRepoUrl.trim() }
        : {}),
      ...(selectedScenarioId === "custom" && customTargetPackage.trim()
        ? { targetPackage: customTargetPackage.trim() }
        : {}),
    };

    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          typeof errBody?.error === "string"
            ? errBody.error
            : `Failed to start speculative run (HTTP ${res.status})`
        );
      }

      const { runId } = (await res.json()) as { runId: string };
      const es = new EventSource(
        `/api/runs/${encodeURIComponent(runId)}/stream`
      );
      eventSourceRef.current = es;

      const handleEvent = (raw: string) => {
        let ev: RunEvent;
        try {
          ev = JSON.parse(raw) as RunEvent;
        } catch {
          return;
        }

        switch (ev.type) {
          case "run:init": {
            setActiveRun(ev.run);
            setSelectedBranchId(ev.run.branches[0]?.id ?? null);
            break;
          }
          case "telemetry:update": {
            setActiveRun((prev) =>
              prev
                ? {
                    ...prev,
                    telemetry: { ...prev.telemetry, ...ev.telemetry },
                  }
                : prev
            );
            break;
          }
          case "branch:update": {
            setActiveRun((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                branches: prev.branches.map((b) =>
                  b.id === ev.branchId ? { ...b, ...ev.patch } : b
                ),
              };
            });
            break;
          }
          case "branch:log": {
            setActiveRun((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                branches: prev.branches.map((b) =>
                  b.id === ev.branchId
                    ? { ...b, logs: [...b.logs, ev.line] }
                    : b
                ),
              };
            });
            break;
          }
          case "diff:ready": {
            setActiveRun((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                branches: prev.branches.map((b) =>
                  b.id === ev.branchId
                    ? {
                        ...b,
                        posixEntries: ev.posixEntries,
                        unifiedPatch: ev.unifiedPatch,
                      }
                    : b
                ),
              };
            });
            break;
          }
          case "run:complete": {
            completedRunRef.current = true;
            setActiveRun(ev.run);
            setSelectedBranchId(pickDefaultBranch(ev.run));
            setIsRunning(false);
            closeStream();
            void refreshLedger();
            break;
          }
          case "run:error": {
            completedRunRef.current = true;
            setErrorMessage(ev.message || "Speculative run failed.");
            setIsRunning(false);
            closeStream();
            void refreshLedger();
            break;
          }
        }
      };

      es.onmessage = (msg) => handleEvent(msg.data);

      // Also listen for named SSE events in case backend emits `event: <type>`
      const eventTypes: RunEvent["type"][] = [
        "run:init",
        "telemetry:update",
        "branch:update",
        "branch:log",
        "diff:ready",
        "run:complete",
        "run:error",
      ];
      for (const evtName of eventTypes) {
        es.addEventListener(evtName, (evt) => {
          const messageEvt = evt as MessageEvent<string>;
          handleEvent(messageEvt.data);
        });
      }

      es.onerror = async () => {
        closeStream();
        if (completedRunRef.current) return;

        // Reconcile final run state from REST endpoint if stream closed right after completion
        const finalRun = await fetchRunDetail(runId);
        if (finalRun) {
          setActiveRun(finalRun);
          setSelectedBranchId(pickDefaultBranch(finalRun));
          if (finalRun.status !== "running") {
            setIsRunning(false);
            void refreshLedger();
            return;
          }
        }
        setIsRunning(false);
        setErrorMessage(
          "Live telemetry stream disconnected before completion. Check SQLite Ledger for persisted state."
        );
      };
    } catch (err) {
      setIsRunning(false);
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to execute speculative fork"
      );
    }
  }, [
    activeView,
    closeStream,
    customRepoUrl,
    customTargetPackage,
    fetchRunDetail,
    isRunning,
    pickDefaultBranch,
    refreshLedger,
    selectedScenarioId,
  ]);

  const handleInspectDiff = useCallback((branchId: StrategyId) => {
    setSelectedBranchId(branchId);
    setActiveView("diff-inspector");
  }, []);

  const handleDownloadPatch = useCallback(
    (branchId: StrategyId) => {
      if (!activeRun) return;
      const url = `/api/runs/${encodeURIComponent(
        activeRun.runId
      )}/patch?branch=${encodeURIComponent(branchId)}`;
      const a = document.createElement("a");
      a.href = url;
      a.download = `verified-${activeRun.runId}.patch`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    },
    [activeRun]
  );

  const handleOpenLedgerRun = useCallback(
    async (runId: string, preferredView?: ActiveView) => {
      const detail = await fetchRunDetail(runId);
      if (!detail) {
        setErrorMessage(`Could not load run ${runId} from SQLite ledger.`);
        return;
      }
      setActiveRun(detail);
      setSelectedScenarioId(detail.scenarioId);
      setSelectedBranchId(pickDefaultBranch(detail));
      setActiveView(
        preferredView ??
          (detail.status === "quarantined"
            ? "diff-inspector"
            : "mission-control")
      );
    },
    [fetchRunDetail, pickDefaultBranch]
  );

  const activeScenarioDef = scenarios.find((s) => s.id === selectedScenarioId);
  const hasQuarantineAlert = Boolean(
    activeRun &&
      (activeRun.status === "quarantined" ||
        activeRun.branches.some(
          (b) => b.status === "quarantined" || b.egressBlocked
        ))
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-[#FAFAFA]">
      <TopBar
        health={
          health
            ? { ...health, mode: activeRun?.mode ?? health.mode }
            : null
        }
        scenarios={scenarios}
        selectedScenarioId={selectedScenarioId}
        onSelectScenario={handleSelectScenario}
        activeView={activeView}
        onChangeView={setActiveView}
        isRunning={isRunning}
        onRunFork={handleRunFork}
        customRepoUrl={customRepoUrl}
        onCustomRepoUrlChange={setCustomRepoUrl}
        customTargetPackage={customTargetPackage}
        onCustomTargetPackageChange={setCustomTargetPackage}
        hasQuarantineAlert={hasQuarantineAlert}
      />

      {activeView !== "audit-ledger" && (
        <TelemetryStrip
          telemetry={activeRun?.telemetry ?? null}
          mode={activeRun?.mode ?? health?.mode}
          isRunning={isRunning}
        />
      )}

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-4 py-4 xl:px-6">
        {/* Error Alert Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-[8px] border border-[#FF3B30]/45 bg-[#FF3B30]/[0.09] px-4 py-2.5 text-[12.5px] text-[#FF6B63]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#FF3B30]" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="rounded-[4px] p-1 text-[#FF6B63] hover:bg-[#FF3B30]/15 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* VIEW 1: MISSION CONTROL */}
        {activeView === "mission-control" && (
          <>
            {/* Compact Scenario & Quarantine Callout Bar */}
            {activeScenarioDef && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#27272A] bg-[#111114] px-4 py-2">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <span
                    className={`rounded-[4px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap ${
                      activeScenarioDef.egressMode === "quarantine-deny"
                        ? "border-[#FF3B30]/40 bg-[#FF3B30]/10 text-[#FF3B30]"
                        : "border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#38BDF8]"
                    }`}
                  >
                    {activeScenarioDef.badge}
                  </span>
                  <span className="text-[12.5px] font-medium text-[#FAFAFA]">
                    {activeScenarioDef.subtitle}
                  </span>
                  <span className="hidden font-mono text-[11px] text-[#71717A] xl:inline">
                    target: {activeRun?.targetPackage || activeScenarioDef.defaultTargetPackage}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {hasQuarantineAlert && activeRun && (
                    <button
                      type="button"
                      onClick={() =>
                        handleInspectDiff(
                          activeRun.branches.find(
                            (b) =>
                              b.status === "quarantined" || b.egressBlocked
                          )?.id ?? activeRun.branches[0].id
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#FF3B30]/45 bg-[#FF3B30]/15 px-2.5 py-1 font-mono text-[11px] font-medium text-[#FF6B63] hover:bg-[#FF3B30]/25 cursor-pointer whitespace-nowrap"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Quarantine Caught · Open Diff
                    </button>
                  )}
                  {!hasQuarantineAlert && activeRun && activeRun.status !== "running" && (
                    <button
                      type="button"
                      onClick={() =>
                        handleInspectDiff(
                          selectedBranchId ??
                            activeRun.winnerBranch ??
                            activeRun.branches[0]?.id ??
                            "full-codemod"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#27272A] bg-[#18181B] px-2.5 py-1 font-mono text-[11px] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA] cursor-pointer whitespace-nowrap"
                    >
                      <FileDiff className="h-3 w-3" />
                      Dual Diff Inspector
                    </button>
                  )}
                </div>
              </div>
            )}

            <BranchGraph
              run={activeRun}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              onInspectDiff={handleInspectDiff}
            />

            <BranchLanes
              run={activeRun}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              onInspectDiff={handleInspectDiff}
              onDownloadPatch={handleDownloadPatch}
            />
          </>
        )}

        {/* VIEW 2: DUAL ARCHIL DIFF INSPECTOR */}
        {activeView === "diff-inspector" && (
          <DiffInspector
            run={activeRun}
            selectedBranchId={selectedBranchId}
            onSelectBranch={setSelectedBranchId}
            onDownloadPatch={handleDownloadPatch}
            onRunFork={handleRunFork}
          />
        )}

        {/* VIEW 3: SQLITE AUDIT LEDGER & CLI PARITY */}
        {activeView === "audit-ledger" && (
          <AuditLedger
            runs={ledgerRuns}
            activeRun={activeRun}
            loadingLedger={loadingLedger}
            onRefresh={() => void refreshLedger()}
            onOpenRun={(runId) => void handleOpenLedgerRun(runId)}
            onOpenDiff={(runId) =>
              void handleOpenLedgerRun(runId, "diff-inspector")
            }
            onRunFork={handleRunFork}
          />
        )}
      </main>
    </div>
  );
}
