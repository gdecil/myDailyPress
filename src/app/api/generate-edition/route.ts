import { NextRequest, NextResponse } from "next/server";
import { extractArticleArray, formatOllamaError, ollamaGenerateJSON } from "@/lib/ollama";
import { appendRunLog, errorReason } from "@/lib/run-log";
import type { GenerateEditionRequest, RawArticle, TranslatedArticle } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300; // La generazione tramite Ollama può richiedere tempo.
const MAX_TRANSLATION_BATCH_SIZE = 5;

/**
 * Prompt di sistema ottimizzato per modelli Qwen:
 * istruzione netta, schema JSON esplicito, divieto di testo extra.
 */
const SYSTEM_PROMPT = [
  "Sei il redattore di un quotidiano italiano che traduce e rielabora notizie internazionali.",
  "Ricevi articoli in una o più lingue originali, indicate nel campo language; traducili in italiano.",
  "Per OGNI articolo restituisci un oggetto con esattamente queste chiavi:",
  '- "id": lo stesso id dell\'articolo in ingresso (obbligatorio, per il matching);',
  '- "titolo_it": titolo giornalistico ad effetto in italiano, mai più di 90 caratteri;',
  '- "occhiello_it": sottotitolo/sommario di una sola riga (max 140 caratteri);',
  '- "riassunto_it": sintesi strutturata e fedele dei fatti, da 120 a 150 parole, in italiano,',
  "  con tono giornalistico autorevole, senza opinioni aggiunte e senza citare la fonte.",
  "Rispondi SOLO con un array JSON valido. Nessun testo prima o dopo, nessun markdown,",
  "nessun commento. Non inventare fatti non presenti nell'articolo.",
].join("\n");

interface LLMItem {
  id?: string;
  titolo_it?: string;
  occhiello_it?: string;
  riassunto_it?: string;
}

const RESPONSE_FORMAT = {
  type: "array",
  items: {
    type: "object",
    properties: {
      id: { type: "string" },
      titolo_it: { type: "string" },
      occhiello_it: { type: "string" },
      riassunto_it: { type: "string" },
    },
    required: ["id", "titolo_it", "occhiello_it", "riassunto_it"],
    additionalProperties: false,
  },
};

/** Tronca il testo a un numero massimo di caratteri, al limite della parola. */
function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/**
 * POST /api/generate-edition
 * Body: { articles: RawArticle[], model: string }
 * Ritorna: { translated: TranslatedArticle[], failed: number, model: string }
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as GenerateEditionRequest | null;
  if (
    !body ||
    !Array.isArray(body.articles) ||
    body.articles.length === 0 ||
    body.articles.length > MAX_TRANSLATION_BATCH_SIZE ||
    typeof body.model !== "string" ||
    body.model.length === 0 ||
    body.model.length > 128 ||
    body.articles.some((article) =>
      !article ||
      typeof article.id !== "string" ||
      typeof article.title !== "string" ||
      article.title.length > 300 ||
      typeof article.description !== "string" ||
      article.description.length > 1000 ||
      typeof article.link !== "string" ||
      article.link.length > 2048 ||
      typeof article.sourceName !== "string" ||
      article.sourceName.length > 200 ||
      typeof article.language !== "string"
    )
  ) {
    return NextResponse.json({ error: "Parametri mancanti (articles, model)." }, { status: 400 });
  }

  const articles = body.articles;
  const byId = new Map<string, RawArticle>(articles.map((a) => [a.id, a]));

  // Payload compatto: solo il necessario alla traduzione, per non saturare il contesto.
  const payload = articles.map((a) => ({
    id: a.id,
    title: a.title,
    language: a.language,
    source: a.sourceName,
    snippet: truncate(a.description || a.title, 600),
  }));

  const prompt = `Articoli da tradurre e rielaborare:\n\n${JSON.stringify(payload)}`;

  let raw: string;
  try {
    raw = await ollamaGenerateJSON({
      model: body.model,
      system: SYSTEM_PROMPT,
      prompt,
      format: RESPONSE_FORMAT,
      temperature: 0.3,
      signal: req.signal,
    });
  } catch (err) {
    const reason = errorReason(err);
    void appendRunLog("generate-edition", "Chiamata a Ollama fallita", {
      model: body.model,
      articleIds: articles.map((a) => a.id),
      titles: articles.map((a) => a.title),
      error: reason,
    });
    return NextResponse.json(
      { error: formatOllamaError(err) },
      { status: 502 }
    );
  }

  // Tentativo robusto: se il JSON è troncato, cerca la parte valida
  let parsed = extractArticleArray(raw) as LLMItem[] | null;
  if (!Array.isArray(parsed)) {
    // Prova a pulire il JSON da testo di contorno e markdown
    const cleaned = raw
      .replace(/```json\n?/g, "")
      .replace(/```\n?/g, "")
      .replace(/^[^{]*/s, "")
      .replace(/[}][}]/g, "}")
      .replace(/\.\s*$/, "");
    parsed = extractArticleArray(cleaned) as LLMItem[] | null;
  }
  if (!Array.isArray(parsed)) {
    // Fallback: prova con le prime 2000 caratteri (il resto è truncato)
    const truncated = raw.slice(0, 2000);
    parsed = extractArticleArray(truncated) as LLMItem[] | null;
  }
  if (!Array.isArray(parsed)) {
    void appendRunLog("generate-edition", "Il modello non ha restituito JSON valido", {
      model: body.model,
      articleIds: articles.map((a) => a.id),
      rawPreview: raw.slice(0, 500),
    });
    return NextResponse.json(
      { error: `Il modello non ha restituito JSON valido. Riprova o prova un altro modello.` },
      { status: 502 }
    );
  }

  const translated: TranslatedArticle[] = [];
  // Aggiunge anche gli articoli saltati con fallback (null)
  const translatedIds = new Set<string>();
  const skipped: Array<{ id: string; title: string; reason: string }> = [];
  for (const item of parsed) {
    const original = typeof item.id === "string" ? byId.get(item.id) : undefined;
    if (!original) {
      skipped.push({
        id: typeof item.id === "string" ? item.id : "(senza id)",
        title: "",
        reason: "id non trovato tra gli articoli inviati",
      });
      continue;
    }
    if (translatedIds.has(original.id)) {
      skipped.push({ id: original.id, title: original.title, reason: "duplicato nella risposta" });
      continue;
    }
    if (!item.titolo_it || !item.riassunto_it) {
      skipped.push({
        id: original.id,
        title: original.title,
        reason: "campi titolo_it o riassunto_it mancanti nella risposta del modello",
      });
      continue;
    }
    translatedIds.add(original.id);
    translated.push({
      ...original,
      titolo_it: String(item.titolo_it).trim(),
      occhiello_it: String(item.occhiello_it ?? "").trim(),
      riassunto_it: String(item.riassunto_it).trim(),
      model: body.model,
    });
  }

  // Articoli inviati che il modello non ha tradotto affatto
  const missing = articles.filter((a) => !translatedIds.has(a.id));
  if (missing.length > 0 || skipped.length > 0) {
    void appendRunLog("generate-edition", "Traduzione parziale del batch", {
      model: body.model,
      sent: articles.length,
      translated: translated.length,
      missing: missing.map((a) => ({ id: a.id, title: a.title })),
      skipped,
    });
  }

  return NextResponse.json({
    translated,
    failed: articles.length - translated.length,
    model: body.model,
  });
}
