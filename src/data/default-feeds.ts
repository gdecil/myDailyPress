import type { FeedSource } from "@/lib/types";

/**
 * Feed RSS predefiniti dei principali quotidiani internazionali.
 * L'utente può attivarli/disattivarli o aggiungerne di nuovi dalle Impostazioni.
 */
const BASE_DEFAULT_FEEDS: FeedSource[] = [
  {
    "name": "The Guardian (World)",
    "url": "https://www.theguardian.com/world/rss",
    "country": "UK",
    "language": "en",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "BBC News (World)",
    "url": "https://feeds.bbci.co.uk/news/world/rss.xml",
    "country": "UK",
    "language": "en",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "NPR News (USA & World)",
    "url": "https://feeds.npr.org/1001/rss.xml",
    "country": "USA",
    "language": "en",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "France 24 (English)",
    "url": "https://www.france24.com/en/rss",
    "country": "Francia",
    "language": "en",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "Deutsche Welle (DW)",
    "url": "https://rss.dw.com/rdf/rss-en-all",
    "country": "Germania",
    "language": "en",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "Al Jazeera English",
    "url": "https://www.aljazeera.com/xml/rss/all.xml",
    "country": "Qatar / Globale",
    "language": "en",
    "category": "Geopolitica",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "El País (Internacional)",
    "url": "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada",
    "country": "Spagna",
    "language": "es",
    "category": "Esteri",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "Le Monde (À la une)",
    "url": "https://www.lemonde.fr/rss/une.xml",
    "country": "Francia",
    "language": "fr",
    "category": "Esteri",
    "fullTextFriendly": false,
    "enabled": true
  },
  {
    "name": "CNBC (Economy & Markets)",
    "url": "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258",
    "country": "USA",
    "language": "en",
    "category": "Economia",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "Ars Technica",
    "url": "https://feeds.arstechnica.com/arstechnica/index",
    "country": "USA",
    "language": "en",
    "category": "Tecnologia",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "The Verge",
    "url": "https://www.theverge.com/rss/index.xml",
    "country": "USA",
    "language": "en",
    "category": "Tecnologia",
    "fullTextFriendly": true,
    "enabled": true
  },
  {
    "name": "ScienceDaily",
    "url": "https://www.sciencedaily.com/rss/all.xml",
    "country": "Globale",
    "language": "en",
    "category": "Scienza",
    "fullTextFriendly": true,
    "enabled": true
  }
];

export const ADDITIONAL_DEFAULT_FEEDS: FeedSource[] = [
  {
    name: "The Diplomat",
    url: "https://thediplomat.com/feed/",
    country: "Internazionale",
    language: "en",
    category: "Geopolitica",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "The Guardian (Business)",
    url: "https://www.theguardian.com/business/rss",
    country: "UK",
    language: "en",
    category: "Economia",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "New Scientist",
    url: "https://www.newscientist.com/feed/home/",
    country: "UK",
    language: "en",
    category: "Scienza",
    fullTextFriendly: true,
    enabled: true,
  },
];

export const DEFAULT_FEEDS: FeedSource[] = [...BASE_DEFAULT_FEEDS, ...ADDITIONAL_DEFAULT_FEEDS];

export const CATEGORIES = [
  "Esteri",
  "Geopolitica",
  "Economia",
  "Tecnologia",
  "Scienza",
] as const;

/** Modelli preimpostati suggeriti (usati come default se installati). */
export const PRESET_MODELS = [
  "qwen3:14b",
  "smtek/Qwen4-35B-A3B:IQ4_XS",
  "mgraffam/qwen3.8-35B-A3B-empero:latest",
];
