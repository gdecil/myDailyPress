"use client";

import Link from "next/link";
import { ArrowLeft, Bookmark, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import ArticlePagination from "@/components/ArticlePagination";
import FrontPageGrid from "@/components/FrontPageGrid";
import FullArticleDrawer from "@/components/FullArticleDrawer";
import RemoteWritePasswordForm from "@/components/RemoteWritePasswordForm";
import { useSavedArticles } from "@/components/SavedArticlesProvider";
import { ARTICLES_PER_PAGE } from "@/lib/article-selection";
import type { TranslatedArticle } from "@/lib/types";

export default function SavedArticlesPage() {
  const { articles: savedArticles, loading, error } = useSavedArticles();
  const [readingArticle, setReadingArticle] = useState<TranslatedArticle | null>(null);
  const [page, setPage] = useState(1);
  const articles = useMemo(
    () => savedArticles.map((entry) => entry.article),
    [savedArticles],
  );
  const pageArticles = articles.slice((page - 1) * ARTICLES_PER_PAGE, page * ARTICLES_PER_PAGE);

  useEffect(() => {
    setPage(1);
  }, [articles]);

  return (
    <div className="paper-grain min-h-screen">
      <nav className="no-print sticky top-0 z-30 bg-[var(--paper-bg)]/95 backdrop-blur border-b border-[var(--rule)] px-4 py-2 flex items-center gap-3 font-sans text-sm">
        <Link href="/" className="inline-flex items-center gap-1 text-xs text-[var(--rule)] hover:text-[var(--ink)]">
          <ArrowLeft size={14} /> Edizione
        </Link>
        <div className="flex-1" />
        <span className="inline-flex items-center gap-1 text-xs">
          <Bookmark size={13} /> {savedArticles.length} salvati
        </span>
        <RemoteWritePasswordForm />
      </nav>

      <main className="max-w-6xl mx-auto px-4 md:px-8 py-8">
        <header className="mb-8 border-b-2 border-[var(--ink)] pb-4">
          <p className="font-sans text-[10px] uppercase tracking-widest text-[var(--rule)] mb-2">
            Archivio personale · SQLite
          </p>
          <h1 className="font-display text-4xl font-bold">Articoli salvati</h1>
        </header>

        {loading && (
          <p className="flex items-center justify-center gap-2 py-16 font-serif italic">
            <Loader2 size={18} className="animate-spin" /> Caricamento archivio…
          </p>
        )}
        {error && (
          <p role="alert" className="py-8 font-sans text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        {!loading && !error && savedArticles.length === 0 && (
          <p className="py-16 text-center font-serif italic text-[var(--rule)]">
            Non hai ancora salvato articoli. Usa «Salva» sulle notizie che vuoi conservare.
          </p>
        )}
        {!loading && savedArticles.length > 0 && (
          <>
            <ArticlePagination
              total={articles.length}
              page={page}
              pageSize={ARTICLES_PER_PAGE}
              onPageChange={setPage}
            />
            <FrontPageGrid articles={pageArticles} onOpen={setReadingArticle} />
            <ArticlePagination
              total={articles.length}
              page={page}
              pageSize={ARTICLES_PER_PAGE}
              onPageChange={setPage}
            />
          </>
        )}
      </main>

      <FullArticleDrawer
        article={readingArticle}
        model={readingArticle?.model ?? "qwen3:14b"}
        onClose={() => setReadingArticle(null)}
      />
    </div>
  );
}
