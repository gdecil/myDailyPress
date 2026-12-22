export interface FeedSource {
  name: string;
  url: string;
  country: string;
  language: string;
  category: string;
  /** La fonte espone il testo integrale (badge "Articolo integrale disponibile"). */
  fullTextFriendly: boolean;
  enabled?: boolean;
  /** Peso nella selezione per rilevanza (1 = neutro). Opzionale. */
  weight?: number;
  /** Numero massimo di articoli di questa fonte nei primi articoli di ogni categoria. */
  maxPerEdition?: number;
}

/** Item grezzo come arriva dal feed RSS (prima della traduzione). */
export interface RawArticle {
  id: string; // hash di url+title, stabile per la cache
  title: string;
  link: string;
  description: string;
  pubDate: string | null;
  imageUrl: string | null;
  sourceName: string;
  country?: string;
  category: string;
  language: string;
  fullTextFriendly: boolean;
}

export type RankingMode = "date" | "relevance";

export interface RankingWeights {
  freshness: number;
  topic: number;
  corroboration: number;
  source: number;
  richness: number;
  locality: number;
}

export interface ScoreParts extends RankingWeights {
  /** Componente topic sostituita dal coseno degli embeddings, quando disponibile. */
  topicEmbedding?: number;
}

/** Metadati opzionali aggiunti dalla selezione per rilevanza. */
export interface RankingMeta {
  score?: number;
  scoreParts?: ScoreParts;
  duplicateCount?: number;
  representativeId?: string;
}

/** Articolo tradotto e impaginabile (output della Fase 1). */
export interface TranslatedArticle extends RawArticle, RankingMeta {
  titolo_it: string;
  occhiello_it: string;
  riassunto_it: string;
  model: string; // modello Ollama che ha prodotto la traduzione
}

export interface SavedArticle {
  article: TranslatedArticle;
  savedAt: string;
  hasFullTextTranslation?: boolean;
}

/** Richiesta di generazione edizione: batch di articoli da tradurre. */
export interface GenerateEditionRequest {
  articles: RawArticle[];
  model: string;
}

export interface GenerateEditionResponse {
  translated: TranslatedArticle[];
  failed: number;
  model: string;
}

/** Informazioni sulla selezione usata per un'edizione (retrocompatibili). */
export interface EditionSelectionInfo {
  mode: RankingMode;
  generatedAt: string;
  scores: Record<string, number>;
  dedupCount: number;
  embeddingModel?: string | null;
  interests?: string[];
}

export interface SharedEditionSnapshot {
  articles: TranslatedArticle[];
  generatedAt: string | null;
  selection?: EditionSelectionInfo;
}

export interface TranslateFullRequest {
  url: string;
  title: string;
  model: string;
}

export interface OllamaModel {
  name: string;
  size: number;
  modified_at?: string;
  details?: {
    parameter_size?: string;
    quantization_level?: string;
    family?: string;
  };
}

/** Impostazioni persistite in LocalStorage. I campi nuovi sono opzionali per retrocompatibilità. */
export interface AppSettings {
  paperName: string;
  model: string;
  darkMode: boolean;
  rankingMode?: RankingMode;
  interests?: string[];
  weights?: Partial<RankingWeights>;
  embeddingModel?: string | null;
  dedupThreshold?: number;
}
