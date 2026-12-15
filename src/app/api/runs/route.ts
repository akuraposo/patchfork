import { NextRequest, NextResponse } from "next/server";
import { listRunsFromLedger } from "@/engine/ledger";
import { startRemediationRun } from "@/engine/orchestrator";
import {
  isValidScenarioId,
  validatePublicRepoUrl,
  validateTargetPackage,
} from "@/engine/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limitParam = request.nextUrl.searchParams.get("limit");
  let limit = 50;
  if (limitParam !== null) {
    if (!/^\d+$/.test(limitParam)) {
      return NextResponse.json(
        { error: "Invalid limit query parameter; expected positive integer" },
        { status: 400 }
      );
    }
    limit = Number.parseInt(limitParam, 10);
    if (limit < 1 || limit > 200) {
      return NextResponse.json(
        { error: "limit must be between 1 and 200" },
        { status: 400 }
      );
    }
  }

  try {
    const runs = listRunsFromLedger(process.cwd(), limit);
    return NextResponse.json(runs);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load runs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 }
    );
  }

  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object" },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const scenarioId = body.scenarioId;
  if (typeof scenarioId !== "string" || !isValidScenarioId(scenarioId)) {
    return NextResponse.json(
      { error: "Invalid or missing scenarioId (expected acme-billing-api | webhook-worker | custom)" },
      { status: 400 }
    );
  }

  let targetPackage: string | undefined;
  if (body.targetPackage !== undefined && body.targetPackage !== null) {
    if (typeof body.targetPackage !== "string") {
      return NextResponse.json(
        { error: "targetPackage must be a string" },
        { status: 400 }
      );
    }
    if (body.targetPackage.trim().length > 0) {
      const check = validateTargetPackage(body.targetPackage);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      targetPackage = check.value;
    }
  }

  let customRepoUrl: string | undefined;
  if (body.customRepoUrl !== undefined && body.customRepoUrl !== null) {
    if (typeof body.customRepoUrl !== "string") {
      return NextResponse.json(
        { error: "customRepoUrl must be a string" },
        { status: 400 }
      );
    }
    if (body.customRepoUrl.trim().length > 0) {
      const urlCheck = validatePublicRepoUrl(body.customRepoUrl);
      if (!urlCheck.ok) {
        return NextResponse.json({ error: urlCheck.error }, { status: 400 });
      }
      customRepoUrl = urlCheck.url;
    }
  }

  if (scenarioId === "custom" && !customRepoUrl) {
    return NextResponse.json(
      { error: "customRepoUrl is required for custom scenario" },
      { status: 400 }
    );
  }

  if (
    scenarioId === "custom" &&
    !process.env.ARCHIL_API_KEY?.trim() &&
    process.env.PATCHFORK_ALLOW_LOCAL_CUSTOM !== "1"
  ) {
    return NextResponse.json(
      {
        error:
          "Custom repository execution requires ARCHIL_API_KEY (Firecracker sandbox isolation) or explicit PATCHFORK_ALLOW_LOCAL_CUSTOM=1 opt-in.",
      },
      { status: 403 }
    );
  }

  try {
    const { runId } = startRemediationRun({
      scenarioId,
      customRepoUrl,
      targetPackage,
    });
    return NextResponse.json({ runId }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to start run";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
