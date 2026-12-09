const COUNTRY_FLAGS: Record<string, string> = {
  Australia: "🇦🇺",
  Brasile: "🇧🇷",
  Canada: "🇨🇦",
  Cina: "🇨🇳",
  "Corea del Sud": "🇰🇷",
  Francia: "🇫🇷",
  Germania: "🇩🇪",
  Giappone: "🇯🇵",
  India: "🇮🇳",
  Israele: "🇮🇱",
  Italia: "🇮🇹",
  Messico: "🇲🇽",
  Polonia: "🇵🇱",
  Qatar: "🇶🇦",
  Spagna: "🇪🇸",
  Svezia: "🇸🇪",
  Turchia: "🇹🇷",
  UK: "🇬🇧",
  Ucraina: "🇺🇦",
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
