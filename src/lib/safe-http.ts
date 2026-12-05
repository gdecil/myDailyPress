import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

const MAX_REDIRECTS = 5;

function isPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [a, b, c] = octets;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && ((b === 0 && c === 0) || b === 168)) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

async function resolvePublicIpv4(hostname: string): Promise<string> {
  if (hostname.endsWith(".") || hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("Host non pubblico non consentito.");
  }

  const records = isIP(hostname) === 4
    ? [{ address: hostname, family: 4 as const }]
    : await lookup(hostname, { all: true, family: 4, verbatim: true });

  if (records.length === 0 || records.some(({ address }) => !isPublicIpv4(address))) {
    throw new Error("Il dominio deve risolvere esclusivamente a indirizzi IPv4 pubblici.");
  }
  return records[0].address;
}

function parsePublicUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("URL non valido.");
  }
  const expectedPort = url.protocol === "https:" ? "443" : "80";
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && url.port !== expectedPort)
  ) {
    throw new Error("Sono consentiti solo URL HTTP(S) pubblici sulle porte standard.");
  }
  url.hash = "";
  return url;
}

function requestText(
  url: URL,
  address: string,
  maxBytes: number,
  signal: AbortSignal | undefined,
  headers: Record<string, string>,
): Promise<{ status: number; location: string | null; body: string }> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        headers,
        signal,
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [{ address, family: 4 }]);
          else callback(null, address, 4);
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const location = response.headers.location ?? null;
        if ([301, 302, 303, 307, 308].includes(status)) {
          response.resume();
          resolve({ status, location, body: "" });
          return;
        }
        if (status !== 200) {
          response.resume();
          reject(new Error(`La fonte ha risposto con HTTP ${status}.`));
          return;
        }

        const chunks: Buffer[] = [];
        let length = 0;
        response.on("data", (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          length += buffer.length;
          if (length > maxBytes) {
            request.destroy(new Error("La risposta supera la dimensione massima consentita."));
            return;
          }
          chunks.push(buffer);
        });
        response.on("end", () =>
          resolve({ status, location: null, body: Buffer.concat(chunks).toString("utf8") }),
        );
        response.on("error", reject);
      },
    );
    request.setTimeout(15000, () => request.destroy(new Error("Timeout durante il recupero della fonte.")));
    request.on("error", reject);
    request.end();
  });
}

export async function fetchPublicText(
  input: string,
  options: {
    maxBytes: number;
    signal?: AbortSignal;
    headers?: Record<string, string>;
  },
): Promise<{ url: string; text: string }> {
  let url = parsePublicUrl(input);
  const headers = {
    "User-Agent": "MyDailyPress/1.0 (+local news reader)",
    Accept: "*/*",
    ...options.headers,
  };

  for (let redirects = 0; ; redirects++) {
    const address = await resolvePublicIpv4(url.hostname);
    const response = await requestText(url, address, options.maxBytes, options.signal, headers);
    if (!response.location) return { url: url.toString(), text: response.body };
    if (redirects >= MAX_REDIRECTS) throw new Error("Troppi reindirizzamenti dalla fonte.");
    url = parsePublicUrl(new URL(response.location, url).toString());
  }
}
