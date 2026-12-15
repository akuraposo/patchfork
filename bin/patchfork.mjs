#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { register as registerEsm, tsImport } from "tsx/esm/api";

const require = createRequire(import.meta.url);
const { register: registerCjs } = require("tsx/cjs/api");
registerCjs();
registerEsm();

const { executeRemediationRunSync } = await tsImport("../src/engine/orchestrator.ts", import.meta.url);
const { listRunsFromLedger } = await tsImport("../src/engine/ledger.ts", import.meta.url);
const { getArchilEnvironmentStatus } = await tsImport("../src/engine/archil-client.ts", import.meta.url);
const {
  isValidScenarioId,
  validatePublicRepoUrl,
  validateTargetPackage,
} = await tsImport("../src/engine/validation.ts", import.meta.url);

function printUsage() {
  console.log(`PatchFork CLI — Speculative Dependency & CVE Remediation Studio

Usage:
  patchfork fix [<targetPackage>] --scenario <acme-billing-api|webhook-worker|custom> [--repo <url>] [--out <file>]
  patchfork runs

Examples:
  node bin/patchfork.mjs fix stripe@14.2.0 --scenario acme-billing-api
  node bin/patchfork.mjs fix webhook-signer@2.0.1 --scenario webhook-worker
  node bin/patchfork.mjs runs
`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const cmd = args[0];
  const positional = [];
  const flags = {};

  for (let i = 1; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        flags[key] = token.slice(eqIdx + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-h") {
      flags.help = true;
    } else {
      positional.push(token);
    }
  }

  return { cmd, positional, flags };
}

async function runFix(positional, flags) {
  const scenarioId = typeof flags.scenario === "string" ? flags.scenario : "acme-billing-api";
  if (!isValidScenarioId(scenarioId)) {
    console.error(`Error: Unknown scenario '${scenarioId}'. Expected: acme-billing-api | webhook-worker | custom`);
    process.exit(1);
  }

  let targetPackage = positional[0];
  if (targetPackage !== undefined) {
    const pkgCheck = validateTargetPackage(targetPackage);
    if (!pkgCheck.ok) {
      console.error(`Error: ${pkgCheck.error}`);
      process.exit(1);
    }
    targetPackage = pkgCheck.value;
  }

  let customRepoUrl;
  if (flags.repo !== undefined) {
    if (typeof flags.repo !== "string") {
      console.error("Error: --repo requires a public http(s) URL value");
      process.exit(1);
    }
    const urlCheck = validatePublicRepoUrl(flags.repo);
    if (!urlCheck.ok) {
      console.error(`Error: ${urlCheck.error}`);
      process.exit(1);
    }
    customRepoUrl = urlCheck.url;
  }

  if (scenarioId === "custom" && !customRepoUrl) {
    console.error("Error: --repo <url> is required when --scenario custom is selected");
    process.exit(1);
  }

  let outFile = "verified.patch";
  if (flags.out !== undefined) {
    if (typeof flags.out !== "string" || !flags.out.trim()) {
      console.error("Error: --out requires a valid output file path");
      process.exit(1);
    }
    outFile = flags.out.trim();
  }

  const envStatus = getArchilEnvironmentStatus();
  console.log("");
  console.log("PatchFork Speculative Remediation Engine");
  console.log("=".repeat(64));
  if (envStatus.mode === "local-rehearsal") {
    console.log("MODE      : LOCAL REHEARSAL MODE (Set ARCHIL_API_KEY for Archil Cloud)");
  } else {
    console.log(`MODE      : ARCHIL CLOUD (${envStatus.region})`);
  }
  console.log(`SCENARIO  : ${scenarioId}`);
  console.log(`TARGET    : ${targetPackage || "(scenario default)"}`);
  console.log("=".repeat(64));

  const result = await executeRemediationRunSync(
    {
      scenarioId,
      targetPackage,
      customRepoUrl,
    },
    (event) => {
      if (event.type === "telemetry:update") {
        const t = event.telemetry;
        if (t.diskId) console.log(`[telemetry] disk=${t.diskId} region=${t.region ?? ""}`);
        if (t.checkpointMs !== undefined && t.checkpointMs !== null) {
          console.log(`[telemetry] checkpoint(${t.baseCheckpoint ?? "hydrated-base"})=${t.checkpointMs}ms`);
        }
        if (t.grepMs !== undefined && t.grepMs !== null) {
          console.log(`[telemetry] grep=${t.grepMs}ms (${t.grepHits ?? 0} hits)`);
        }
      } else if (event.type === "branch:update") {
        const p = event.patch;
        if (p.status === "winner" || p.status === "penalized" || p.status === "failed" || p.status === "quarantined") {
          console.log(`[branch:${event.branchId}] ${p.status.toUpperCase()} — ${p.verdictNote ?? ""}`);
        }
      }
    }
  );

  console.log("");
  console.log("Branch Summary");
  console.log("-".repeat(92));
  console.log(
    "STRATEGY".padEnd(20) +
      "STATUS".padEnd(14) +
      "TESTS".padEnd(10) +
      "TSC".padEnd(7) +
      "POSIX".padEnd(8) +
      "UNAUTH".padEnd(8) +
      "EXEC"
  );
  console.log("-".repeat(92));
  for (const b of result.branches) {
    console.log(
      b.id.padEnd(20) +
        b.status.padEnd(14) +
        `${b.testsPassed}/${b.testsTotal}`.padEnd(10) +
        (b.typecheckPassed ? "ok" : "err").padEnd(7) +
        String(b.posixMutationCount).padEnd(8) +
        String(b.unauthorizedWrites.length).padEnd(8) +
        `${b.execMs ?? "-"}ms`
    );
  }
  console.log("-".repeat(92));
  console.log(`Run ID    : ${result.runId}`);
  console.log(`Disk ID   : ${result.telemetry.diskId}`);
  console.log(`Outcome   : ${result.status.toUpperCase()}${result.winnerBranch ? ` (winner: ${result.winnerBranch})` : ""}`);
  console.log(`Ledger    : ${result.sqlitePath}`);

  if (result.winnerBranch) {
    const winner = result.branches.find((b) => b.id === result.winnerBranch);
    if (winner?.unifiedPatch) {
      const targetOut = path.resolve(process.cwd(), outFile);
      writeFileSync(targetOut, winner.unifiedPatch, "utf8");
      console.log(`Patch     : saved to ${targetOut} (${winner.unifiedPatch.split("\n").length} lines)`);
    }
  } else {
    console.log("Patch     : NOT emitted (no clean winner; inspect POSIX blast radius / quarantine details)");
  }
  console.log("");

  if (result.status === "failed") {
    process.exitCode = 1;
  }
}

function runList() {
  const runs = listRunsFromLedger();
  if (runs.length === 0) {
    console.log("No runs recorded in .patchfork/runs.sqlite yet.");
    return;
  }
  console.log("RUN ID".padEnd(14) + "SCENARIO".padEnd(20) + "MODE".padEnd(17) + "STATUS".padEnd(14) + "WINNER".padEnd(18) + "TESTS");
  console.log("-".repeat(96));
  for (const r of runs) {
    console.log(
      r.runId.padEnd(14) +
        r.scenarioId.padEnd(20) +
        r.mode.padEnd(17) +
        r.status.padEnd(14) +
        (r.winnerBranch ?? "-").padEnd(18) +
        r.testsSummary
    );
  }
}

const { cmd, positional, flags } = parseArgs(process.argv);
if (!cmd || cmd === "--help" || cmd === "-h" || flags.help) {
  printUsage();
  process.exit(0);
}

if (cmd === "fix") {
  runFix(positional, flags).catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
} else if (cmd === "runs") {
  runList();
} else {
  console.error(`Unknown command: ${cmd}`);
  printUsage();
  process.exit(1);
}
