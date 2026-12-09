export interface FeedSource {
  name: string;
  url: string;
  country: string;
  language: string;
  category: string;
  /** La fonte espone il testo integrale (badge "Articolo integrale disponibile"). */
  fullTextFriendly: boolean;
  enabled?: boolean;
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

/** Articolo tradotto e impaginabile (output della Fase 1). */
export interface TranslatedArticle extends RawArticle {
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

export interface SharedEditionSnapshot {
  articles: TranslatedArticle[];
  generatedAt: string | null;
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

/** Impostazioni persistite in LocalStorage. */
export interface AppSettings {
  paperName: string;
  model: string;
  darkMode: boolean;
}
