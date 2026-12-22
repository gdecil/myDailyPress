import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

/**
 * Log testuale delle esecuzioni (edizione / traduzioni) per il debug.
 * I file finiscono in <cartella del run>/logs/run-YYYY-MM-DD.log (una riga JSON per evento).
 * Non deve mai interrompere la richiesta: ogni errore di scrittura viene ignorato.
 */
const LOG_DIR = path.join(process.cwd(), "logs");

export async function appendRunLog(
  scope: string,
  message: string,
  details?: Record<string, unknown>,
): Promise<void> {
  try {
    await mkdir(LOG_DIR, { recursive: true });
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const file = path.join(LOG_DIR, `run-${day}.log`);
    const line = JSON.stringify({
      ts: now.toISOString(),
      scope,
      message,
      ...(details ? { details } : {}),
    });
    await appendFile(file, `${line}\n`, "utf8");
  } catch {
    /* il logging non deve mai interrompere la richiesta */
  }
}

/** Motivo leggibile da un errore sconosciuto. */
export function errorReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  return String(error);
}
