import { NextResponse, type NextRequest } from "next/server";
import { appendRunLog } from "@/lib/run-log";

export const runtime = "nodejs";

const ALLOWED_SCOPES = new Set(["selection", "dedup", "embedding"]);

/** Log best-effort lato client: non deve mai bloccare la generazione dell'edizione. */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { scope?: unknown; message?: unknown; details?: unknown };
    const scope = typeof body.scope === "string" && ALLOWED_SCOPES.has(body.scope) ? body.scope : "selection";
    const message = typeof body.message === "string" ? body.message.slice(0, 300) : "";
    if (!message) return NextResponse.json({ ok: false }, { status: 400 });
    const details =
      body.details && typeof body.details === "object" && !Array.isArray(body.details)
        ? (body.details as Record<string, unknown>)
        : undefined;
    appendRunLog(scope, message, details);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
