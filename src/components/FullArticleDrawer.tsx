"use client";

import { AlertTriangle, Bookmark, Check, ExternalLink, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import type { TranslatedArticle } from "@/lib/types";

interface FullArticleDrawerProps {
  article: TranslatedArticle | null;
  model: string;
  onClose: () => void;
}

type Phase = "idle" | "extracting" | "translating" | "done" | "error";

/**
 * Pannello laterale di lettura ("Modalità Articolo"):
 * estrae il testo integrale e mostra la traduzione streaming da Ollama.
 */
export default function FullArticleDrawer({ article, model, onClose }: FullArticleDrawerProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [translationModel, setTranslationModel] = useState(model);
  const [errorMsg, setErrorMsg] = useState("");
  const [savingTranslation, setSavingTranslation] = useState(false);
  const [saveTranslationError, setSaveTranslationError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const {
    articles: savedArticles,
    loading: savedArticlesLoading,
    canManageSavedArticles,
    saveFullArticleTranslation,
  } = useSavedArticles();
  const hasSavedFullTranslation = article
    ? savedArticles.some(
        (saved) =>
          saved.article.id === article.id && saved.hasFullTextTranslation === true,
      )
    : false;

  // Reset a ogni nuovo articolo aperto
  useEffect(() => {
    setPhase("idle");
    setStatusMsg("");
    setTranslatedText("");
    setTranslationModel(model);
    setErrorMsg("");
    setSavingTranslation(false);
    setSaveTranslationError("");
  }, [article?.id, model]);

  const startTranslation = useCallback(async () => {
    if (!article || savedArticlesLoading) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setPhase("extracting");
    setStatusMsg(
      hasSavedFullTranslation
        ? "Caricamento della traduzione salvata…"
        : "Estrazione del testo integrale…",
    );
    setTranslatedText("");
    setTranslationModel(model);
    setErrorMsg("");

    try {
      if (hasSavedFullTranslation) {
        const response = await fetch(
          `/api/saved-articles?translationFor=${encodeURIComponent(article.id)}`,
          { signal: ctrl.signal },
        );
        const result = (await response.json().catch(() => null)) as
          | { translation?: string; model?: string; error?: string }
          | null;
        if (!response.ok || typeof result?.translation !== "string") {
          throw new Error(result?.error ?? `Errore ${response.status} nel recupero della traduzione salvata.`);
        }
        setTranslatedText(result.translation);
        setTranslationModel(result.model ?? model);
        setStatusMsg("Traduzione recuperata dall'archivio SQLite.");
        setPhase("done");
        return;
      }

      const res = await fetch("/api/translate-full", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: article.link, title: article.titolo_it, model }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error ?? `Errore ${res.status}`);
      }

      // Leggi lo stream NDJSON di eventi
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamError = false;
      let receivedText = false;
      const processLine = (line: string) => {
        if (!line.trim()) return;
        let ev: { type: string; message?: string; text?: string };
        try {
          ev = JSON.parse(line) as typeof ev;
        } catch {
          throw new Error("Risposta non valida durante la traduzione dell'articolo.");
        }
        if (ev.type === "status") {
          setStatusMsg(ev.message ?? "");
          if (ev.message?.toLowerCase().includes("traduzione")) setPhase("translating");
        } else if (ev.type === "chunk" && ev.text) {
          receivedText = true;
          setPhase("translating");
          setTranslatedText((prev) => prev + ev.text);
        } else if (ev.type === "error") {
          streamError = true;
          setErrorMsg(ev.message ?? "Errore sconosciuto");
          setPhase("error");
        } else if (ev.type === "done" && !streamError) {
          setPhase("done");
        }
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
      if (streamError) {
        setPhase("error");
      } else if (!receivedText) {
        setErrorMsg("La traduzione è terminata senza produrre testo. Riprova o scegli un altro modello.");
        setPhase("error");
      } else {
        setPhase("done");
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setErrorMsg(String(err));
      setPhase("error");
    }
  }, [article, model, savedArticlesLoading, hasSavedFullTranslation]);

  // Avvia la traduzione all'apertura del drawer
  useEffect(() => {
    if (article && !savedArticlesLoading) void startTranslation();
    return () => abortRef.current?.abort();
  }, [article, savedArticlesLoading, startTranslation]);

  const saveTranslation = async () => {
    if (!article || phase !== "done" || !translatedText) return;
    setSavingTranslation(true);
    setSaveTranslationError("");
    try {
      await saveFullArticleTranslation(article, translatedText, model);
    } catch (error) {
      setSaveTranslationError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setSavingTranslation(false);
    }
  };

  // Auto-scroll durante lo streaming
  useEffect(() => {
    if (phase === "translating" && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [translatedText, phase]);

  // Mantieni il focus nel drawer mentre è aperto.
  useEffect(() => {
    if (!article) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const drawer = drawerRef.current;
    const focusable = () =>
      Array.from(drawer?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? []);
    focusable()[0]?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
      } else if (event.key === "Tab") {
        const items = focusable();
        if (items.length === 0) {
          event.preventDefault();
          drawer?.focus();
        } else if (event.shiftKey && document.activeElement === items[0]) {
          event.preventDefault();
          items[items.length - 1].focus();
        } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
          event.preventDefault();
          items[0].focus();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [article]);

  if (!article) return null;

  return (
    <>
      {/* Overlay */}
      <div
        className="no-print fixed inset-0 bg-black/40 z-40 transition-opacity"
        onClick={onClose}
        aria-hidden
      />
      {/* Drawer laterale */}
      <aside
        ref={drawerRef}
        className="drawer no-print fixed top-0 right-0 h-full w-full max-w-2xl z-50 bg-[var(--paper-bg)] shadow-2xl flex flex-col border-l border-[var(--rule)]"
        role="dialog"
        aria-modal="true"
        aria-label="Lettura articolo integrale"
        tabIndex={-1}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-5 border-b border-[var(--rule)]">
          <div>
            <p className="font-sans text-[10px] uppercase tracking-widest text-[var(--rule)] mb-1">
              {article.sourceName} · {article.category}
            </p>
            <h2 className="font-display font-bold text-2xl leading-tight">{article.titolo_it}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Chiudi"
            className="p-2 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Corpo scorrevole */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
          {(phase === "extracting" || phase === "translating") && (
            <div className="flex items-center gap-2 font-sans text-sm text-[var(--rule)] mb-4">
              <Loader2 size={15} className="animate-spin" />
              {statusMsg} {!article.fullTextFriendly && " (fonte senza testo integrale: possibile paywall)"}
            </div>
          )}

          {phase === "error" && (
            <div className="flex items-start gap-2 p-3 mb-4 rounded bg-red-900/5 dark:bg-red-400/10 text-red-800 dark:text-red-300 font-sans text-sm">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <div>
                <p>{errorMsg}</p>
                <button
                  onClick={() => void startTranslation()}
                  className="mt-2 underline hover:no-underline"
                >
                  Riprova
                </button>
              </div>
            </div>
          )}

          {saveTranslationError && (
            <p role="alert" className="mb-4 font-sans text-sm text-red-700 dark:text-red-300">
              {saveTranslationError}
            </p>
          )}

          {translatedText ? (
            <div
              className={`font-serif text-[17px] leading-relaxed ${
                phase === "translating" ? "streaming-cursor" : ""
              }`}
            >
              {translatedText
                .split(/\n\s*\n/)
                .filter((paragraph) => paragraph.trim())
                .map((paragraph, index) => (
                  <p key={index} className={index > 0 ? "mt-4" : ""}>
                    {paragraph}
                  </p>
                ))}
            </div>
          ) : (
            phase !== "error" && (
              <p className="font-serif italic text-[var(--rule)]">
                In attesa della traduzione integrale…
              </p>
            )
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-3 font-sans text-xs">
          <a
            href={article.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:underline"
          >
            Fonte originale: {getHostname(article.link)} <ExternalLink size={12} />
          </a>
          <div className="flex flex-wrap items-center gap-3">
            {canManageSavedArticles && phase === "done" && translatedText && (
              <button
                type="button"
                onClick={() => void saveTranslation()}
                disabled={savingTranslation || hasSavedFullTranslation}
                className="inline-flex items-center gap-1.5 border border-[var(--rule)] rounded px-2.5 py-1.5 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-60"
              >
                {savingTranslation ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : hasSavedFullTranslation ? (
                  <Check size={13} />
                ) : (
                  <Bookmark size={13} />
                )}
                {savingTranslation
                  ? "Salvataggio…"
                  : hasSavedFullTranslation
                    ? "Traduzione salvata"
                    : "Salva traduzione"}
              </button>
            )}
            <span className="text-[var(--rule)]">Tradotto da {translationModel}</span>
          </div>
        </div>
      </aside>
    </>
  );
}

function getHostname(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return "link esterno";
  }
}
