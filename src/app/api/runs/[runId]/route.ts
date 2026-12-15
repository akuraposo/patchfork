import { NextRequest, NextResponse } from "next/server";
import { getActiveRun } from "@/engine/orchestrator";
import { isValidRunId } from "@/engine/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ runId: string }> }
) {
  const { runId } = await context.params;
  if (!isValidRunId(runId)) {
    return NextResponse.json({ error: "Invalid runId format" }, { status: 400 });
  }

  try {
    const run = getActiveRun(runId);
    if (!run) {
      return NextResponse.json({ error: `Run '${runId}' not found` }, { status: 404 });
    }
    return NextResponse.json(run);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read run";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
