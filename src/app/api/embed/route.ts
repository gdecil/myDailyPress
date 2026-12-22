import { NextResponse, type NextRequest } from "next/server";
import { ollamaEmbed } from "@/lib/ollama";
import { appendRunLog, errorReason } from "@/lib/run-log";

export const runtime = "nodejs";

/** Embeddings opzionali: se il modello manca, risponde 200 con available:false. */
export async function POST(request: NextRequest) {
  let body: { model?: unknown; input?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "JSON non valido." }, { status: 400 });
  }

  const model = typeof body.model === "string" ? body.model.trim().slice(0, 128) : "";
  const input = Array.isArray(body.input)
    ? body.input.filter((value): value is string => typeof value === "string").slice(0, 64).map((value) => value.slice(0, 2000))
    : typeof body.input === "string"
      ? [body.input.slice(0, 2000)]
      : [];

  if (!model || input.length === 0) {
    return NextResponse.json({ error: "model e input sono obbligatori." }, { status: 400 });
  }

  try {
    const embeddings = await ollamaEmbed(model, input);
    return NextResponse.json({ available: true, model, embeddings });
  } catch (error) {
    appendRunLog("embedding", "Modello embedding non disponibile, fallback euristico", {
      model,
      error: errorReason(error),
    });
    return NextResponse.json({ available: false, model, embeddings: [], error: errorReason(error) });
  }
}
