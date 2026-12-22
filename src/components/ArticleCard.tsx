"use client";

import { Bookmark, ExternalLink, FileText, Star } from "lucide-react";
import { useState } from "react";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import type { TranslatedArticle } from "@/lib/types";

interface ArticleCardProps {
  article: TranslatedArticle;
  variant?: "apertura" | "spalla" | "normale" | "breve";
  onOpen: (article: TranslatedArticle) => void;
}

const ARTICLE_DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function formatPublishedAt(pubDate: string | null): { dateTime?: string; label: string } {
  if (!pubDate) return { label: "Data e ora non disponibili" };
  const date = new Date(pubDate);
  if (Number.isNaN(date.getTime())) return { label: "Data e ora non disponibili" };
  return {
    dateTime: date.toISOString(),
    label: ARTICLE_DATE_FORMATTER.format(date),
  };
}

function scoreTitle(article: TranslatedArticle): string {
  const parts = article.scoreParts;
  if (!parts) return "Punteggio di rilevanza";
  const rows = [
    `Freschezza: ${parts.freshness.toFixed(2)}`,
    `Tema: ${parts.topic.toFixed(2)}`,
    `Corroborazione: ${parts.corroboration.toFixed(2)}`,
    `Fonte: ${parts.source.toFixed(2)}`,
    `Ricchezza: ${parts.richness.toFixed(2)}`,
    `Località: ${parts.locality.toFixed(2)}`,
  ];
  if (typeof parts.topicEmbedding === "number") rows.push(`Tema (embedding): ${parts.topicEmbedding.toFixed(2)}`);
  return rows.join(" · ");
}

export default function ArticleCard({ article, variant = "normale", onOpen }: ArticleCardProps) {
  const isApertura = variant === "apertura";
  const isBreve = variant === "breve";
  const publishedAt = formatPublishedAt(article.pubDate);
  const { savedIds, toggleSaved } = useSavedArticles();
  const isSaved = savedIds.has(article.id);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  async function handleToggleSaved() {
    setSaving(true);
    setSaveError("");
    try {
      await toggleSaved(article);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  function titleSize(): string {
    if (isApertura) return "text-3xl md:text-5xl";
    if (variant === "spalla") return "text-xl md:text-2xl";
    return "text-lg";
  }

  return (
    <article
      className={`print-break-inside-avoid group ${
        isApertura ? "" : "border-t border-[var(--rule)] pt-3"
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        className="w-full cursor-pointer text-left"
        onClick={() => onOpen(article)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen(article);
          }
        }}
      >
        {/* Meta: fonte, categoria, data e ora */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[10px] uppercase tracking-widest text-[var(--rule)] mb-1.5">
          <span className="font-semibold">{article.sourceName}</span>
          <span>·</span>
          <span>{article.category}</span>
          <span>·</span>
          {publishedAt.dateTime ? (
            <time dateTime={publishedAt.dateTime} title={`Pubblicato il ${publishedAt.label}`}>
              {publishedAt.label}
            </time>
          ) : (
            <span>{publishedAt.label}</span>
          )}
          {typeof article.score === "number" && article.score > 0 && (
            <>
              <span>·</span>
              <span
                className="inline-flex items-center gap-1 rounded-sm bg-amber-900/5 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-400/10 dark:text-amber-300"
                title={scoreTitle(article)}
                aria-label={`Punteggio rilevanza ${article.score.toFixed(2)}`}
              >
                <Star size={10} aria-hidden="true" />
                {article.score.toFixed(2)}
              </span>
            </>
          )}
          {typeof article.duplicateCount === "number" && article.duplicateCount > 0 && (
            <>
              <span>·</span>
              <span
                className="inline-flex items-center gap-1 rounded-sm bg-black/[0.03] px-1.5 py-0.5 dark:bg-white/5"
                title={`Titolo simile trovato in ${article.duplicateCount + 1} fonti; mostrato il rappresentante più recente.`}
              >
                {article.duplicateCount + 1} fonti
              </span>
            </>
          )}
        </div>

        {/* Immagine principale solo per l'apertura */}
        {isApertura && article.imageUrl && (
          <figure className="mb-3">
            {/* eslint-disable-next-line @next/next/no-img-element — URL esterni arbitrari dai feed */}
            <img
              src={article.imageUrl}
              alt=""
              className="w-full max-h-[420px] object-cover grayscale-[15%] group-hover:grayscale-0 transition-all duration-500"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </figure>
        )}

        {/* Titolo */}
        <h2
          className={`font-display font-bold leading-tight group-hover:underline decoration-1 underline-offset-4 ${titleSize()}`}
        >
          {article.titolo_it}
        </h2>

        {/* Occhiello */}
        {!isBreve && article.occhiello_it && (
          <p className="font-serif italic text-[var(--ink)] opacity-80 mt-1 text-sm md:text-base leading-snug">
            {article.occhiello_it}
          </p>
        )}

        {/* Riassunto: breve = nascosto, apertura con drop cap */}
        {!isBreve && (
          <p
            className={`font-serif text-[15px] leading-relaxed mt-2 ${
              isApertura ? "dropcap" : ""
            }`}
          >
            {article.riassunto_it}
          </p>
        )}
      </div>

      {/* L'estrazione viene tentata anche per fonti che pubblicano solo l'anteprima RSS. */}
      <div className="flex items-center justify-between gap-2 mt-2 font-sans text-[10px] uppercase tracking-wider">
        <div className="flex items-center gap-2">
          {article.link && (
            <button
              type="button"
              onClick={() => onOpen(article)}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm hover:underline ${
                article.fullTextFriendly
                  ? "text-emerald-800 dark:text-emerald-400 bg-emerald-900/5 dark:bg-emerald-400/10"
                  : "text-[var(--rule)] bg-black/[0.03] dark:bg-white/5"
              }`}
              title={
                article.fullTextFriendly
                  ? "La fonte dichiara disponibile il testo integrale"
                  : "Il feed contiene solo un'anteprima; prova comunque l'estrazione del testo integrale"
              }
            >
              <FileText size={11} />
              {article.fullTextFriendly ? "Articolo integrale disponibile" : "Prova articolo integrale"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleSaved()}
            disabled={saving}
            aria-pressed={isSaved}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:underline disabled:opacity-50"
            title={isSaved ? "Rimuovi dagli articoli salvati" : "Salva per dopo"}
          >
            <Bookmark size={11} fill={isSaved ? "currentColor" : "none"} />
            {saving ? "Salvataggio…" : isSaved ? "Salvato" : "Salva"}
          </button>
        </div>
        {article.link && (
          <a
            href={article.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:underline no-print"
          >
            Fonte originale <ExternalLink size={10} />
          </a>
        )}
      </div>
      {saveError && (
        <p role="status" className="mt-1 font-sans text-[10px] text-red-700 dark:text-red-300">
          {saveError}
        </p>
      )}
    </article>
  );
}
