import { NextResponse } from "next/server";
import { SCENARIOS } from "@/engine/scenarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(SCENARIOS);
}
