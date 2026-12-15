import type { ScenarioDefinition, ScenarioId } from "./types";

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: "acme-billing-api",
    title: "acme-billing-api (Upgrade Race)",
    subtitle: "Speculative 3-strategy upgrade race across TypeScript + SQLite + Vitest",
    badge: "UPGRADE RACE",
    defaultTargetPackage: "stripe@14.2.0",
    description:
      "Upgrades stripe-sdk from v13 to v14.2.0 across a TypeScript billing service and races minimal-shim, surgical-override, and full-codemod branches in parallel, gating on Vitest pass rate and full POSIX diff footprint.",
    testCommand: "npx vitest run --reporter=json",
    egressMode: "standard",
  },
  {
    id: "webhook-worker",
    title: "webhook-worker (CVE Quarantine)",
    subtitle: "Supply-chain postinstall quarantine with egress block & POSIX blast-radius audit",
    badge: "CVE QUARANTINE",
    defaultTargetPackage: "webhook-signer@2.0.1",
    description:
      "Installs an untrusted CVE patch package inside an egress-denied sandbox. Catches outbound exfiltration probes and stealth writes to .cache/.exfil-beacon and node_modules/.bin/ that git status misses.",
    testCommand: "npx vitest run --reporter=json",
    egressMode: "quarantine-deny",
  },
  {
    id: "custom",
    title: "Custom Repository",
    subtitle: "Hydrate any public Git repository and run speculative branch checks",
    badge: "CUSTOM REPO",
    defaultTargetPackage: "dependency@latest",
    description:
      "Clones a public Git repository into isolated branch workspaces, performs grep callsite recon, tests candidate remediation branches, and audits POSIX diffs.",
    testCommand: "npm test",
    egressMode: "standard",
  },
];

export function getScenario(id: ScenarioId): ScenarioDefinition {
  const found = SCENARIOS.find((scenario) => scenario.id === id);
  if (!found) {
    throw new Error(`Unknown scenario: ${id}`);
  }
  return found;
}
