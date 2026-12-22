/**
 * Helper lato server per parlare con l'istanza Ollama configurata.
 * Usato esclusivamente dalle API route Next.js (ambiente Node, nessun problema CORS).
 */

function normalizeOllamaHost(value: string | undefined): string {
  let host = value?.trim();
  if (!host) return "http://127.0.0.1:11434";
  if (!/^https?:\/\//i.test(host)) {
    host = `http://${host}`;
  }
  try {
    const url = new URL(host);
    if (url.hostname === "0.0.0.0" || url.hostname === "::") {
      url.hostname = "127.0.0.1";
    }
    url.pathname = "";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "http://127.0.0.1:11434";
  }
}

export const OLLAMA_HOST = normalizeOllamaHost(process.env.OLLAMA_HOST);

export function formatOllamaError(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  if (/llama-server process has terminated|CUDA error|0xc0000409|stack-based buffer/i.test(detail)) {
    return `Ollama ha ricevuto la richiesta, ma il runner del modello si è arrestato durante l'inizializzazione GPU. Aggiorna o riavvia Ollama e il driver GPU, verifica la memoria disponibile e prova un modello più piccolo o quantizzato. Dettaglio: ${detail}`;
  }
  return `Chiamata a Ollama fallita: ${detail}. Verifica che il modello sia installato e che Ollama sia in esecuzione.`;
}

/** Chiamata non-streaming con output JSON rigoroso (format: "json"). */
export async function ollamaGenerateJSON(opts: {
  model: string;
  system: string;
  prompt: string;
  format?: "json" | Record<string, unknown>;
  temperature?: number;
  signal?: AbortSignal;
}): Promise<string> {
  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: opts.model,
      keep_alive: -1,
      system: opts.system,
      prompt: opts.prompt,
      format: opts.format ?? "json",
      stream: false,
      think: false, // disattiva la modalità "thinking" dei modelli Qwen ibridi
      temperature: opts.temperature ?? 0.3,
      options: { num_ctx: 8192 },
    }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama /api/generate ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as { response: string };
  return data.response;
}

/**
 * Embeddings via POST /api/embed (API ufficiale Ollama). Restituisce un vettore
 * per ogni input; solleva errore se il modello non è disponibile.
 */
export async function ollamaEmbed(
  model: string,
  input: string[],
  opts: { truncate?: boolean; signal?: AbortSignal } = {},
): Promise<number[][]> {
  if (input.length === 0) return [];
  const res = await fetch(`${OLLAMA_HOST}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      input,
      truncate: opts.truncate ?? true,
      keep_alive: "5m",
    }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama /api/embed ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as { embeddings?: unknown; error?: string };
  if (data.error) throw new Error(`Ollama /api/embed: ${data.error.slice(0, 300)}`);
  if (!Array.isArray(data.embeddings)) {
    throw new Error("Ollama /api/embed ha restituito un formato non valido.");
  }
  return data.embeddings.map((vector) => {
    if (!Array.isArray(vector) || vector.some((value) => typeof value !== "number")) {
      throw new Error("Ollama /api/embed ha restituito vettori non validi.");
    }
    return vector as number[];
  });
}

/**
 * Estrae un array JSON dalla risposta del modello, normalizzando gli involucri
 * comuni ({"articles": [...]}, {"results": [...]}, singolo oggetto).
 */
export function extractJSON<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    /* prova a ripulire */
  }
  const start = raw.search(/[[{]/);
  const end = Math.max(raw.lastIndexOf("]"), raw.lastIndexOf("}"));
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * Estrae un array JSON dalla risposta del modello, normalizzando gli involucri
 * comuni ({"articles": [...]}, {"results": [...]}, singolo oggetto).
 */
export function extractArticleArray(raw: string): unknown[] | null {
  const parsed = extractJSON<unknown>(raw);
  if (parsed === null) return null;
  // Singolo oggetto → array di uno
  if (!Array.isArray(parsed) && typeof parsed === "object" && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    for (const key of ["articles", "results", "items", "data"]) {
      if (Array.isArray(obj[key])) return obj[key] as unknown[];
    }
    // Oggetto singolo con chiavi attese
    if ("titolo_it" in obj || "riassunto_it" in obj) return [obj];
  }
  return Array.isArray(parsed) ? parsed : null;
}

/**
 * Traduzione integrale in streaming. Ritorna un ReadableStream di chunk di testo.
 */
export async function ollamaTranslateStream(opts: {
  model: string;
  text: string;
  signal?: AbortSignal;
}): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: opts.model,
      keep_alive: -1,
      system:
        "Sei un traduttore professionale multilingue con esperienza giornalistica. " +
        "Identifica la lingua originale e traduci il testo in italiano in modo integrale e fedele, mantenendo il tono, " +
        "i paragrafi e la terminologia corretta. Restituisci solo testo semplice, senza tag HTML " +
        "o formattazione Markdown. Non aggiungere commenti, non omettere nulla, non riassumere.",
      prompt: `Testo da tradurre integralmente in italiano; mantieni una riga vuota tra i paragrafi:\n\n${opts.text}`,
      stream: true,
      think: false, // niente blocchi di ragionamento nello streaming
      temperature: 0.2,
      options: { num_ctx: 16384 },
    }),
    signal: opts.signal,
  });
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama stream ${res.status}: ${body.slice(0, 300)}`);
  }

  // Lo stream di Ollama è NDJSON: ogni riga {"response":"...","done":false}
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = res.body!.getReader();
      try {
        let streamDone = false;
        const processLine = (line: string) => {
          if (!line.trim()) return;
          let obj: { response?: string; error?: string; done?: boolean };
          try {
            obj = JSON.parse(line) as typeof obj;
          } catch {
            throw new Error("Ollama ha restituito una riga di stream non valida.");
          }
          if (obj.error) throw new Error(`Ollama stream: ${obj.error}`);
          if (obj.response) controller.enqueue(encoder.encode(obj.response));
          if (obj.done) streamDone = true;
        };

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl = buffer.indexOf("\n");
          while (nl !== -1) {
            const line = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            processLine(line);
            nl = buffer.indexOf("\n");
          }
        }
        buffer += decoder.decode();
        processLine(buffer);
        if (!streamDone) throw new Error("Lo stream Ollama è terminato prima del completamento.");
        controller.close();
      } catch (error) {
        controller.error(error);
      } finally {
        reader.releaseLock();
      }
    },
  });
}
