import { describe, it, expect } from "vitest";
import {
  validatePublicRepoUrl,
  isValidRunId,
  isValidScenarioId,
  isValidStrategyId,
  validateTargetPackage,
  stripAnsiCodes,
} from "../validation";
import { createUnifiedFileDiff } from "../diff-util";
import { SCENARIOS, getScenario } from "../scenarios";

describe("PatchFork engine validation", () => {
  it("accepts valid public HTTPS GitHub URLs and rejects SSRF / local paths", () => {
    expect(validatePublicRepoUrl("https://github.com/akuraposo/patchfork").ok).toBe(true);
    expect(validatePublicRepoUrl("http://127.0.0.1:8080/repo").ok).toBe(false);
    expect(validatePublicRepoUrl("file:///etc/passwd").ok).toBe(false);
    expect(validatePublicRepoUrl("--upload-pack=evil").ok).toBe(false);
  });

  it("validates runId, scenarioId, strategyId, targetPackage, and strips ANSI codes", () => {
    expect(isValidRunId("pf-12ab34cd")).toBe(true);
    expect(isValidRunId("../etc/passwd")).toBe(false);
    expect(isValidScenarioId("acme-billing-api")).toBe(true);
    expect(isValidScenarioId("unknown")).toBe(false);
    expect(isValidStrategyId("full-codemod")).toBe(true);
    expect(isValidStrategyId("invalid")).toBe(false);
    expect(validateTargetPackage("stripe@14.2.0").ok).toBe(true);
    expect(validateTargetPackage("bad; rm -rf /").ok).toBe(false);
    expect(stripAnsiCodes("\u001b[32mPASS\u001b[39m")).toBe("PASS");
  });
});

describe("PatchFork unified diff builder", () => {
  it("generates git-apply compatible unified patches", () => {
    const patch = createUnifiedFileDiff(
      "src/app.ts",
      "const version = 1;\nexport default version;\n",
      "const version = 2;\nexport default version;\n"
    );
    expect(patch).toContain("diff --git a/src/app.ts b/src/app.ts");
    expect(patch).toContain("-const version = 1;");
    expect(patch).toContain("+const version = 2;");
  });
});

describe("PatchFork scenario catalog", () => {
  it("exposes acme-billing-api, webhook-worker, and custom scenarios", () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(ids).toEqual(["acme-billing-api", "webhook-worker", "custom"]);
    expect(getScenario("webhook-worker").egressMode).toBe("quarantine-deny");
  });
});
