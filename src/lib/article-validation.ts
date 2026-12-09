import type { TranslatedArticle } from "@/lib/types";

export function isTranslatedArticle(value: unknown): value is TranslatedArticle {
  if (!value || typeof value !== "object") return false;
  const article = value as Record<string, unknown>;
  const boundedString = (key: string, maxLength: number) =>
    typeof article[key] === "string" &&
    (article[key] as string).length <= maxLength;
  const optionalText = (key: string, maxLength: number) =>
    article[key] === null ||
    (typeof article[key] === "string" && (article[key] as string).length <= maxLength);
  const linkIsValid =
    typeof article.link === "string" &&
    article.link.length <= 2048 &&
    (() => {
      if (!article.link) return true;
      try {
        const url = new URL(article.link);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    })();

  return (
    boundedString("id", 128) &&
    article.id !== "" &&
    boundedString("title", 300) &&
    linkIsValid &&
    boundedString("description", 1000) &&
    optionalText("pubDate", 100) &&
    optionalText("imageUrl", 2048) &&
    boundedString("sourceName", 200) &&
    (article.country === undefined || boundedString("country", 100)) &&
    boundedString("category", 50) &&
    boundedString("language", 20) &&
    typeof article.fullTextFriendly === "boolean" &&
    boundedString("titolo_it", 300) &&
    boundedString("occhiello_it", 500) &&
    boundedString("riassunto_it", 5000) &&
    boundedString("model", 128)
  );
}
