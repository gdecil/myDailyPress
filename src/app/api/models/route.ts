import { NextResponse } from "next/server";
import { OLLAMA_HOST } from "@/lib/ollama";
import type { OllamaModel } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models
 * Proxy dell'istanza Ollama configurata lato server per elencare i modelli.
 */
export async function GET() {
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/tags`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Ollama ${res.status}`);
    const data = (await res.json()) as { models?: OllamaModel[] };
    return NextResponse.json({
      models: (data.models ?? []).map((m) => ({
        name: m.name,
        size: m.size,
        parameter_size: m.details?.parameter_size,
        quantization_level: m.details?.quantization_level,
        modified_at: m.modified_at,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Impossibile contattare Ollama su ${OLLAMA_HOST}. È in esecuzione?`, detail: String(err) },
      { status: 502 }
    );
  }
}
