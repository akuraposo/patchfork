import { NextResponse } from "next/server";
import { getArchilEnvironmentStatus } from "@/engine/archil-client";
import type { HealthResponse } from "@/engine/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const status = getArchilEnvironmentStatus();
  const body: HealthResponse = {
    ok: true,
    mode: status.mode,
    archilRegion: status.region,
    hasArchilKey: status.hasArchilKey,
    hasGeminiKey: status.hasGeminiKey,
    sdkVersions: status.sdkVersions,
  };
  return NextResponse.json(body);
}
