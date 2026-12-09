"use client";

import { Bookmark, Loader2 } from "lucide-react";
import { useState } from "react";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import type { TranslatedArticle } from "@/lib/types";

export default function SaveArticleButton({ article }: { article: TranslatedArticle }) {
  const { savedIds, toggleSaved } = useSavedArticles();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isSaved = savedIds.has(article.id);

  async function handleToggleSaved() {
    setSaving(true);
    setError("");
    try {
      await toggleSaved(article);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={() => void handleToggleSaved()}
        disabled={saving}
        aria-pressed={isSaved}
        aria-label={isSaved ? "Rimuovi dai salvati" : "Salva articolo"}
        className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-2.5 py-1.5 font-sans text-[10px] text-[var(--ink)] hover:bg-black/[0.08] disabled:opacity-50 dark:bg-white/[0.06] dark:hover:bg-white/[0.12]"
      >
        {saving ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <Bookmark size={12} fill={isSaved ? "currentColor" : "none"} />
        )}
        {saving ? "Salvataggio…" : isSaved ? "Salvato" : "Salva"}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-48 text-right font-sans text-[10px] text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
