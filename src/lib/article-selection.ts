import type { RawArticle } from "@/lib/types";

export const ARTICLES_PER_PAGE = 10;
export const MAX_ARTICLES_PER_CATEGORY = 30;

export function limitArticlesPerCategory<T extends RawArticle>(articles: T[]): T[] {
  const newestFirst = [...articles].sort((a, b) => {
    const dateA = Date.parse(a.pubDate ?? "") || 0;
    const dateB = Date.parse(b.pubDate ?? "") || 0;
    return dateB - dateA;
  });
  const counts = new Map<string, number>();

  return newestFirst.filter((article) => {
    const category = article.category.trim().toLowerCase();
    const count = counts.get(category) ?? 0;
    if (count >= MAX_ARTICLES_PER_CATEGORY) return false;
    counts.set(category, count + 1);
    return true;
  });
}
