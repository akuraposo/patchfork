import { createRequire } from "node:module";
import { ArchilCloudClient, getArchilEnvironmentStatus } from "../src/engine/archil-client";

async function main() {
  const strict = process.argv.includes("--strict");
  const status = getArchilEnvironmentStatus();
  const aiSdkMod = await import("@archildata/ai-sdk");
  const aiSdkReady =
    typeof aiSdkMod.createDiskTools === "function" &&
    typeof aiSdkMod.createArchilSandboxSession === "function";

  console.log("PatchFork — Archil SDK & Environment Verification");
  console.log("=".repeat(52));
  console.log(`Mode          : ${status.mode}`);
  console.log(`Region        : ${status.region}`);
  console.log(`Control URL   : ${status.controlBaseUrl}`);
  console.log(`disk SDK      : v${status.sdkVersions.disk}`);
  console.log(`ai-sdk        : v${status.sdkVersions.aiSdk} (${aiSdkReady ? "loaded" : "missing"})`);
  console.log(`ARCHIL_API_KEY: ${status.hasArchilKey ? "configured" : "unset"}`);
  console.log(`GEMINI_API_KEY: ${status.hasGeminiKey ? "configured" : "unset"}`);

  // Verify Node SQLite support
  let sqliteAvailable = false;
  try {
    const req = createRequire(import.meta.url);
    const sqlite = req("node:sqlite") as { DatabaseSync?: unknown };
    sqliteAvailable = typeof sqlite.DatabaseSync === "function";
  } catch {
    sqliteAvailable = false;
  }
  console.log(`node:sqlite   : ${sqliteAvailable ? "available" : "unavailable (JSONL fallback)"}`);

  if (!aiSdkReady) {
    throw new Error("@archildata/ai-sdk exports failed to load");
  }

  if (!status.hasArchilKey) {
    console.log("");
    console.log("LOCAL REHEARSAL MODE (Set ARCHIL_API_KEY for Archil Cloud)");
    console.log("To run live Archil Cloud verification:");
    console.log("  1. Redeem $100 free credits: https://console.archil.com/redeem?code=HOLIDAYHACK");
    console.log("  2. Copy .env.example to .env.local and set ARCHIL_API_KEY + ARCHIL_REGION");
    console.log("  3. Re-run: npm run verify:archil");
    if (strict) {
      process.exit(1);
    }
    return;
  }

  console.log("");
  console.log("Running live Archil Cloud connectivity check...");
  const client = new ArchilCloudClient();
  const started = performance.now();
  const connectivity = await client.verifyConnectivity();
  const listMs = Math.round(performance.now() - started);

  console.log(`Connected to Archil (${connectivity.region}) in ${listMs}ms`);
  console.log(`Existing disks visible: ${connectivity.diskCount}`);
  if (connectivity.sampleDiskIds.length > 0) {
    console.log(`Sample disk IDs: ${connectivity.sampleDiskIds.join(", ")}`);
  }

  if (process.argv.includes("--smoke")) {
    const diskName = `patchfork-verify-${Date.now().toString(36)}`;
    const { disk, durationMs: createMs } = await client.ensureDisk(diskName);
    console.log(`Created smoke disk ${disk.id} in ${createMs}ms`);
    try {
      await disk.putObject("hello.txt", "patchfork-verify\n");
      const tools = await client.getAiTools(disk);
      const listed = await tools.list_files.execute({});
      console.log(`createDiskTools() -> list_files returned ${JSON.stringify(listed).slice(0, 120)}`);
      const grepRes = await client.grep(disk, { directory: "", pattern: "patchfork-verify" });
      console.log(
        `disk.grep() -> ${grepRes.result.matches.length} hit(s) in ${grepRes.result.durationMs ?? grepRes.durationMs}ms`
      );
      const execRes = await client.execOnDisk(disk, "ls -la /mnt/archil/archil");
      console.log(`disk.exec() -> exit ${execRes.result.exitCode} in ${execRes.durationMs}ms`);
    } finally {
      await disk.delete();
      console.log(`Cleaned up smoke disk ${disk.id}`);
    }
  }
}

main().catch((err) => {
  console.error("Verification failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
