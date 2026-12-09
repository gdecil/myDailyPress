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
    "country": "Qatar",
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
  {
    name: "ANSA (Top News)",
    url: "https://www.ansa.it/sito/notizie/topnews/topnews_rss.xml",
    country: "Italia",
    language: "it",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "The Japan Times",
    url: "https://www.japantimes.co.jp/feed/",
    country: "Giappone",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "CBC News (Top Stories)",
    url: "https://www.cbc.ca/webfeed/rss/rss-topstories",
    country: "Canada",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "ABC News Australia",
    url: "https://www.abc.net.au/news/feed/51120/rss.xml",
    country: "Australia",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "The Hindu (National)",
    url: "https://www.thehindu.com/news/national/feeder/default.rss",
    country: "India",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "BBC News Brasil",
    url: "https://feeds.bbci.co.uk/portuguese/rss.xml",
    country: "Brasile",
    language: "pt",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "Yonhap News (English)",
    url: "https://en.yna.co.kr/RSS/news.xml",
    country: "Corea del Sud",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "South China Morning Post",
    url: "https://www.scmp.com/rss/4/feed",
    country: "Cina",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "Hürriyet Daily News",
    url: "https://www.hurriyetdailynews.com/rss",
    country: "Turchia",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "Ukrainska Pravda (English)",
    url: "https://www.pravda.com.ua/eng/rss/",
    country: "Ucraina",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "The Times of Israel",
    url: "https://www.timesofisrael.com/feed/",
    country: "Israele",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "The Local Sweden",
    url: "https://www.thelocal.se/feed/",
    country: "Svezia",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "Notes from Poland",
    url: "https://notesfrompoland.com/feed/",
    country: "Polonia",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
  {
    name: "Mexico News Daily",
    url: "https://mexiconewsdaily.com/feed/",
    country: "Messico",
    language: "en",
    category: "Esteri",
    fullTextFriendly: true,
    enabled: true,
  },
];

export const DEFAULT_FEEDS: FeedSource[] = [...BASE_DEFAULT_FEEDS, ...ADDITIONAL_DEFAULT_FEEDS];

export const COUNTRIES = [
  "Australia",
  "Brasile",
  "Canada",
  "Cina",
  "Corea del Sud",
  "Francia",
  "Germania",
  "Giappone",
  "India",
  "Israele",
  "Italia",
  "Messico",
  "Polonia",
  "Qatar",
  "Spagna",
  "Svezia",
  "Turchia",
  "UK",
  "Ucraina",
  "USA",
] as const;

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
