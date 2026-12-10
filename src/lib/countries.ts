const COUNTRY_FLAGS: Record<string, string> = {
  Argentina: "🇦🇷",
  Arabia: "🇸🇦",
  "Arabia Saudita": "🇸🇦",
  Australia: "🇦🇺",
  Austria: "🇦🇹",
  Belgio: "🇧🇪",
  Brasile: "🇧🇷",
  Bulgaria: "🇧🇬",
  Canada: "🇨🇦",
  Cile: "🇨🇱",
  Cina: "🇨🇳",
  Colombia: "🇨🇴",
  "Corea del Sud": "🇰🇷",
  Croazia: "🇭🇷",
  Danimarca: "🇩🇰",
  Egitto: "🇪🇬",
  "Emirati Arabi Uniti": "🇦🇪",
  Finlandia: "🇫🇮",
  Filippine: "🇵🇭",
  Francia: "🇫🇷",
  Germania: "🇩🇪",
  Grecia: "🇬🇷",
  "Hong Kong": "🇭🇰",
  Ungheria: "🇭🇺",
  Indonesia: "🇮🇩",
  Iran: "🇮🇷",
  Irlanda: "🇮🇪",
  Giappone: "🇯🇵",
  India: "🇮🇳",
  Israele: "🇮🇱",
  Italia: "🇮🇹",
  Kenya: "🇰🇪",
  Malaysia: "🇲🇾",
  Messico: "🇲🇽",
  Nigeria: "🇳🇬",
  Norvegia: "🇳🇴",
  "Nuova Zelanda": "🇳🇿",
  "Paesi Bassi": "🇳🇱",
  Pakistan: "🇵🇰",
  Perù: "🇵🇪",
  Polonia: "🇵🇱",
  Portogallo: "🇵🇹",
  Qatar: "🇶🇦",
  Romania: "🇷🇴",
  Russia: "🇷🇺",
  Singapore: "🇸🇬",
  Spagna: "🇪🇸",
  Sudafrica: "🇿🇦",
  Svezia: "🇸🇪",
  Svizzera: "🇨🇭",
  Thailandia: "🇹🇭",
  Turchia: "🇹🇷",
  UK: "🇬🇧",
  Ucraina: "🇺🇦",
  Venezuela: "🇻🇪",
  Vietnam: "🇻🇳",
  USA: "🇺🇸",
};

export function countrySlug(country: string): string {
  return country
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function countryFlag(country: string): string {
  return COUNTRY_FLAGS[country] ?? "🌍";
}

export function canonicalCountry(country: string): string {
  return country === "Qatar / Globale" ? "Qatar" : country;
}

export function isSelectableCountry(country: string): boolean {
  const value = country.trim().toLowerCase();
  return Boolean(value) && value !== "—" && !value.includes("globale") && !value.includes("internazionale");
}
