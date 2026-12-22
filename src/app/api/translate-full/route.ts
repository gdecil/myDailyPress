import { NextRequest } from "next/server";
import { extractFromHtml } from "@extractus/article-extractor";
import { DomUtils, parseDocument } from "htmlparser2";
import { formatOllamaError, ollamaTranslateStream } from "@/lib/ollama";
import { FALLBACK_MODEL } from "@/lib/storage";
import { appendRunLog, errorReason } from "@/lib/run-log";
import { fetchPublicText } from "@/lib/safe-http";

export const runtime = "nodejs";
export const maxDuration = 600; // traduzione integrale lunga: niente timeout breve

function articleHtmlToText(html: string): string {
  const withParagraphBreaks = html
    .replace(/<br\b[^>]*\/?\s*>/gi, "\n")
    .replace(
      /<(\/?)(p|div|section|article|li|h[1-6]|blockquote|figcaption|figure|tr|ul|ol)\b[^>]*>/gi,
      (_tag, closing: string, name: string) =>
        name.toLowerCase() === "li" && !closing ? "\n- " : "\n\n",
    );

  return DomUtils.textContent(parseDocument(withParagraphBreaks))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * POST /api/translate-full
 * Body: { url, title, model }
 * Ritorna: stream NDJSON di eventi:
 *   { type: "status", message } | { type: "meta", title, wordCount }
 *   | { type: "chunk", text }  | { type: "error", message } | { type: "done" }
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    url?: string;
    title?: string;
    model?: string;
  } | null;

  if (
    !body?.url ||
    body.url.length > 2048 ||
    !body.model ||
    body.model.length > 128 ||
    (body.title?.length ?? 0) > 300
  ) {
    return Response.json({ error: "Parametri mancanti (url, model)." }, { status: 400 });
  }
  const url = body.url;
  const model = body.model;

  const encoder = new TextEncoder();
  const send = (controller: ReadableStreamDefaultController, obj: unknown) =>
    controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        send(controller, { type: "status", message: "Estrazione del testo integrale…" });

        let article: Awaited<ReturnType<typeof extractFromHtml>> = null;
        let extractionError: unknown;
        for (const headers of [
          {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
          { "User-Agent": "MyDailyPress/1.0 (+local news reader)" },
        ] as Array<Record<string, string>>) {
          try {
            const fetched = await fetchPublicText(url, {
              maxBytes: 5_000_000,
              signal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
              headers,
            });
            article = await extractFromHtml(fetched.text, fetched.url);
            if (article?.content) break;
          } catch (err) {
            extractionError = err;
          }
        }

        let text = articleHtmlToText(article?.content ?? "");
        if (!text) {
          // Fallback: descrizione/estratto breve dall'articolo
          text = articleHtmlToText(article?.description ?? "");
        }
        if (!text || text.length < 200) {
          const reason = extractionError instanceof Error ? ` ${extractionError.message}` : "";
          void appendRunLog("translate-full", "Estrazione testo integrale fallita", {
            url,
            model,
            error: errorReason(extractionError ?? "nessun contenuto estratto"),
          });
          send(controller, {
            type: "error",
            message: `Impossibile estrarre il testo integrale da questa fonte. L'articolo potrebbe essere protetto o dietro paywall.${reason}`,
          });
          send(controller, { type: "done" });
          controller.close();
          return;
        }

        // Limita a ~12k parole per non saturare il contesto del modello.
        const words = text.split(/\s+/);
        if (words.length > 12000) text = `${words.slice(0, 12000).join(" ")} […]`;

        send(controller, {
          type: "meta",
          title: article?.title || body.title || "",
          wordCount: text.split(/\s+/).length,
        });
        send(controller, { type: "status", message: "Traduzione integrale in corso…" });

        let emitted = false;
        const onChunk = (chunk: string) => {
          emitted = true;
          send(controller, { type: "chunk", text: chunk });
        };
        const streamWithModel = async (useModel: string) => {
          const chunks = await ollamaTranslateStream({
            model: useModel,
            text,
            signal: req.signal,
          });
          const reader = chunks.getReader();
          const decoder = new TextDecoder();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const decoded = decoder.decode(value, { stream: true });
            if (decoded) onChunk(decoded);
          }
          const remaining = decoder.decode();
          if (remaining) onChunk(remaining);
        };

        try {
          await streamWithModel(model);
        } catch (err) {
          if (model === FALLBACK_MODEL || emitted) throw err;
          void appendRunLog("translate-full", `Modello ${model} fallito, uso il fallback ${FALLBACK_MODEL}`, {
            url,
            model,
            error: errorReason(err),
          });
          // Il modello primario ha fallito: prova il fallback
          send(controller, {
            type: "status",
            message: `Modello ${model} non disponibile, uso ${FALLBACK_MODEL}…`,
          });
          await streamWithModel(FALLBACK_MODEL);
        }

        send(controller, { type: "done" });
      } catch (err) {
        void appendRunLog("translate-full", "Traduzione integrale fallita", {
          url,
          model,
          error: errorReason(err),
        });
        send(controller, { type: "error", message: formatOllamaError(err) });
        send(controller, { type: "done" });
      }
      // close fuori dal finally: evita "Controller is already closed"
      // se una write precedente ha già chiuso lo stream.
      try {
        controller.close();
      } catch {
        /* già chiuso */
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
