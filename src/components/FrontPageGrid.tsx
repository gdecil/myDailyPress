"use client";

import type { TranslatedArticle } from "@/lib/types";
import ArticleCard from "./ArticleCard";

interface FrontPageGridProps {
  articles: TranslatedArticle[];
  onOpen: (article: TranslatedArticle) => void;
}

/**
 * Griglia editoriale asimmetrica stile quotidiano:
 * - colonna sinistra (2/3): Apertura + spalla affiancati
 * - colonna destra (1/3): brevi in colonna con filetti
 */
export default function FrontPageGrid({ articles, onOpen }: FrontPageGridProps) {
  if (articles.length === 0) return null;

  const apertura = articles[0];
  const spalla = articles.slice(1, 5); // fino a 4 articoli di spalla
  const brevi = articles.slice(5); // il resto va in colonna "brevi"

  return (
    <div className="print-stack grid grid-cols-1 lg:grid-cols-3 gap-x-8">
      {/* --- Colonne principali (apertura + spalla) --- */}
      <div className="lg:col-span-2">
        {/* Apertura: 2 colonne piene con immagine */}
        <section aria-label="Apertura" className="pb-4 mb-4 border-b border-[var(--rule)]">
          <ArticleCard article={apertura} variant="apertura" onOpen={onOpen} />
        </section>

        {/* Spalla: griglia 2 colonne con filetto verticale */}
        {spalla.length > 0 && (
          <section
            aria-label="Articoli di spalla"
            className="grid grid-cols-1 md:grid-cols-2 gap-x-6 divide-y md:divide-y-0 md:divide-x divide-[var(--rule)] pb-4"
          >
            {spalla.map((a, i) => (
              <div key={a.id} className={i === 0 ? "" : "md:pl-6 pt-3 md:pt-0"}>
                <ArticleCard article={a} variant="spalla" onOpen={onOpen} />
              </div>
            ))}
          </section>
        )}
      </div>

      {/* --- Colonna brevi --- */}
      {brevi.length > 0 && (
        <aside className="lg:border-l lg:border-[var(--rule)] lg:pl-8">
          <h3 className="font-display font-bold text-xl border-b-2 border-[var(--ink)] pb-1 mb-3 uppercase tracking-wide">
            In breve
          </h3>
          <div className="space-y-4">
            {brevi.map((a) => (
              <ArticleCard key={a.id} article={a} variant="breve" onOpen={onOpen} />
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
