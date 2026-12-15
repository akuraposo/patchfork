import type { ScenarioId, StrategyId } from "./types";

const RUN_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;
const TARGET_PACKAGE_RE = /^[a-zA-Z0-9._/@:+-]{1,120}$/;

export const VALID_SCENARIO_IDS = new Set<ScenarioId>([
  "acme-billing-api",
  "webhook-worker",
  "custom",
]);

export const VALID_STRATEGY_IDS = new Set<StrategyId>([
  "minimal-shim",
  "surgical-override",
  "full-codemod",
]);

export function isValidRunId(runId: string): boolean {
  return RUN_ID_RE.test(runId);
}

export function isValidScenarioId(id: string): id is ScenarioId {
  return VALID_SCENARIO_IDS.has(id as ScenarioId);
}

export function isValidStrategyId(id: string): id is StrategyId {
  return VALID_STRATEGY_IDS.has(id as StrategyId);
}

export function validateTargetPackage(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "targetPackage must not be empty" };
  }
  if (!TARGET_PACKAGE_RE.test(trimmed) || trimmed.includes("..") || trimmed.startsWith("-")) {
    return {
      ok: false,
      error: "targetPackage contains invalid characters (allowed: npm package@version format)",
    };
  }
  return { ok: true, value: trimmed };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "::" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".localhost")
  ) {
    return true;
  }

  // IPv4 private, loopback, link-local, CGNAT, and metadata ranges
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((n) => n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  // IPv6 unique local (fc00::/7), link-local (fe80::/10), mapped IPv4
  if (
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80:") ||
    lower.startsWith("::ffff:")
  ) {
    return true;
  }

  return false;
}

export function validatePublicRepoUrl(
  raw: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500 || trimmed.startsWith("-") || /[\r\n\0\s]/.test(trimmed)) {
    return { ok: false, error: "customRepoUrl must be a valid public http(s) repository URL" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "customRepoUrl is not a valid URL" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "customRepoUrl must use http:// or https:// protocol" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "customRepoUrl must not embed credentials" };
  }
  if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      ok: false,
      error: "customRepoUrl must target a public host (loopback and private network hosts are blocked)",
    };
  }

  return { ok: true, url: parsed.toString() };
}

export function stripAnsiCodes(text: string): string {
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}
