import assert from "node:assert/strict";
import { test } from "node:test";
import { dedupArticles, selectArticles } from "./article-ranking";
import type { RawArticle } from "./types";

function article(
  id: string,
  title: string,
  source: string,
  pubDate: string,
  category = "esteri",
  description = "Descrizione di prova sufficientemente lunga per superare la soglia di ricchezza del contenuto.",
): RawArticle {
  return {
    id,
    title,
    link: `https://example.com/${id}`,
    description,
    pubDate,
    imageUrl: "https://example.com/image.jpg",
    sourceName: source,
    category,
    language: "it",
    fullTextFriendly: true,
  };
}

test("titoli quasi identici di tre fonti vengono fusi in un solo rappresentante", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  const articles = [
    article("a", "Il governo approva la nuova legge sul lavoro", "ANSA", "2026-12-19T10:00:00Z"),
    article("b", "Governo approva la nuova legge sul lavoro - Reuters", "Reuters", "2026-12-19T11:00:00Z"),
    article("c", "Il governo approva nuova legge sul lavoro", "AGI", "2026-12-19T09:00:00Z"),
  ];
  const result = dedupArticles(articles);
  assert.equal(result.kept.length, 1);
  assert.equal(result.kept[0].id, "b");
  assert.equal(result.duplicates.length, 2);
  const group = result.groups.get(result.kept[0].id) ?? [];
  assert.equal(group.length, 3);
  assert.deepEqual(new Set(group), new Set(["a", "b", "c"]));

  const ranked = selectArticles(articles, { mode: "relevance", now });
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].id, "b");
  assert.equal(ranked[0].duplicateCount, 2);
});

test("titoli con le stesse parole mesi diversi non vengono fusi", () => {
  const articles = [
    article("a", "Il governo approva la nuova legge sul lavoro", "ANSA", "2026-01-10T10:00:00Z"),
    article("b", "Il governo approva la nuova legge sul lavoro", "ANSA", "2026-06-10T10:00:00Z"),
  ];
  assert.equal(dedupArticles(articles, { windowMs: 48 * 60 * 60 * 1000 }).kept.length, 2);
});

test("un articolo vecchio con topic alto perde contro uno recente", () => {
  const now = Date.parse("2026-12-19T12:00:00Z");
  const articles = [
    article("old", "Intelligenza artificiale e semiconduttori in Europa", "ANSA", "2026-09-01T10:00:00Z"),
    article("new", "Il futuro dell'intelligenza artificiale", "Reuters", "2026-12-19T11:00:00Z"),
  ];
  const ranked = selectArticles(articles, {
    mode: "relevance",
    now,
    interests: ["intelligenza artificiale"],
  });
  assert.equal(ranked[0].id, "new");
});

test("il cap per fonte limita gli articoli per fonte nei primi della categoria", () => {
  const base = Date.parse("2026-12-19T12:00:00Z");
  const ansaTopics = [
    "Governo approva bilancio sanità pubblica",
    "Terremoto colpisce costa adriatica centrale",
    "Sciopero trasporti nazionali domani mattina",
    "Nuovo ponte autostradale inaugurato Piemonte",
    "Scuole chiudono emergenza maltempo Veneto",
    "Processo storico tribunale Milano concluso",
    "Festival cinema Venezia annuncia vincitori",
    "Raccolta agricola frumento calo produzione",
    "Elezioni regionali Sicilia risultati definitivi",
    "Mostra arte contemporanea Roma apertura",
    "Incendio boschivo Sardegna evacuazioni residenti",
    "Treno alta velocità ritardo record Firenze",
    "Università Bologna ricerca tumori scoperta",
    "Museo Napoli reperti archeologici restituiti",
    "Porto Genova traffico container crescita",
    "Meteo neve abbondante Alpi settimana",
    "Teatro Scala stagione lirica programma",
    "Ospedale Torino trapianto cuore riuscito",
    "Mercato immobiliare prezzi Milano aumentano",
    "Parco nazionale Abruzzo orsi avvistamento",
  ];
  const reutersTopics = [
    "Federal Reserve raises interest rates again",
    "SpaceX launches new satellite constellation mission",
    "Oil prices surge after Middle East tensions",
    "China exports slump signals global slowdown",
    "UN climate summit reaches draft agreement",
  ];
  const articles = ansaTopics.map((title, index) =>
    article(`ansa-${index}`, title, "ANSA", new Date(base - index * 60_000).toISOString()),
  ).concat(
    reutersTopics.map((title, index) =>
      article(`rep-${index}`, title, "Reuters", new Date(base - index * 60_000).toISOString()),
    ),
  );
  const ranked = selectArticles(articles, { mode: "relevance", now: base, maxPerSource: 4, maxPerCategory: 30 });
  const top30 = ranked.slice(0, 30);
  assert.equal(top30.filter((item) => item.sourceName === "ANSA").length, 4);
  assert.equal(top30.filter((item) => item.sourceName === "Reuters").length, 4);
});

test("la modalità date mantiene l'ordine cronologico e non genera punteggi", () => {
  const articles = [
    article("old", "Titolo vecchio", "ANSA", "2026-12-18T10:00:00Z"),
    article("new", "Titolo nuovo", "Reuters", "2026-12-19T10:00:00Z"),
  ];
  const ranked = selectArticles(articles, { mode: "date" });
  assert.deepEqual(ranked.map((item) => item.id), ["new", "old"]);
  assert.ok(ranked.every((item) => item.score === 0 && item.duplicateCount === 0));
});
