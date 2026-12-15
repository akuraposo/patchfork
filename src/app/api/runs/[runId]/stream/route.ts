import { NextRequest, NextResponse } from "next/server";
import { hasRun, subscribeToRun } from "@/engine/orchestrator";
import { isValidRunId } from "@/engine/validation";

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
  if (!hasRun(runId)) {
    return NextResponse.json({ error: `Run '${runId}' not found` }, { status: 404 });
  }

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const closeSafely = () => {
        if (closed) return;
        closed = true;
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      request.signal.addEventListener("abort", closeSafely);

      const sub = subscribeToRun(runId, (event) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          closeSafely();
          return;
        }

        if (event.type === "run:complete" || event.type === "run:error") {
          closeSafely();
        }
      });

      if (closed) {
        sub();
      } else {
        unsubscribe = sub;
      }
    },
    cancel() {
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
