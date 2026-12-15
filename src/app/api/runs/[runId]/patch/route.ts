import { NextRequest, NextResponse } from "next/server";
import { getActiveRun } from "@/engine/orchestrator";
import { isValidRunId, isValidStrategyId } from "@/engine/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ runId: string }> }
) {
  const { runId } = await context.params;
  if (!isValidRunId(runId)) {
    return NextResponse.json({ error: "Invalid runId format" }, { status: 400 });
  }

  const requestedBranch = request.nextUrl.searchParams.get("branch");
  if (requestedBranch !== null && !isValidStrategyId(requestedBranch)) {
    return NextResponse.json(
      { error: `Invalid branch strategy '${requestedBranch}'` },
      { status: 400 }
    );
  }

  const run = getActiveRun(runId);
  if (!run) {
    return NextResponse.json({ error: `Run '${runId}' not found` }, { status: 404 });
  }

  if (!requestedBranch && !run.winnerBranch) {
    return NextResponse.json(
      {
        error: `Run '${runId}' has no promoted winner branch (status: ${run.status}). Pass ?branch=<strategyId> explicitly to inspect an unpromoted diff.`,
      },
      { status: 409 }
    );
  }

  const branchId = requestedBranch ?? run.winnerBranch!;
  const branch = run.branches.find((b) => b.id === branchId);
  if (!branch) {
    return NextResponse.json(
      { error: `Branch '${branchId}' not found for run '${runId}'` },
      { status: 404 }
    );
  }

  if (!branch.unifiedPatch.trim()) {
    return NextResponse.json(
      {
        error: `No clean git-tracked patch available for branch '${branch.id}' (status: ${branch.status})`,
      },
      { status: 404 }
    );
  }

  return new NextResponse(branch.unifiedPatch, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="verified-${runId}.patch"`,
      "Cache-Control": "no-store",
    },
  });
}
