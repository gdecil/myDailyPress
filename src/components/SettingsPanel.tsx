"use client";

import { Cpu, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, COUNTRIES, PRESET_MODELS } from "@/data/default-feeds";
import type { AppSettings, FeedSource, OllamaModel } from "@/lib/types";

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  feeds: FeedSource[];
  onFeedsChange: (feeds: FeedSource[]) => void;
  settings: AppSettings;
  onSettingsChange: (settings: AppSettings) => void;
}

/**
 * Pannello impostazioni: gestione fonti RSS, filtri categoria/keyword,
 * selettore modello Ollama e nome del giornale.
 */
export default function SettingsPanel({
  open,
  onClose,
  feeds,
  onFeedsChange,
  settings,
  onSettingsChange,
}: SettingsPanelProps) {
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [modelsError, setModelsError] = useState("");
  const [loadingModels, setLoadingModels] = useState(false);
  const [newFeed, setNewFeed] = useState({ name: "", url: "", category: "Esteri", country: "" });
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Carica i modelli installati da Ollama all'apertura
  useEffect(() => {
    if (!open) return;
    setLoadingModels(true);
    setModelsError("");
    fetch("/api/models")
      .then(async (res) => {
        const data = (await res.json()) as { models?: OllamaModel[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
        setModels(data.models ?? []);
      })
      .catch((err: Error) => setModelsError(err.message))
      .finally(() => setLoadingModels(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const focusable = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? []);
    focusable()[0]?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        panel?.focus();
      } else if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
        event.preventDefault();
        items[0].focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  if (!open) return null;

  function toggleFeed(url: string) {
    onFeedsChange(feeds.map((f) => (f.url === url ? { ...f, enabled: !f.enabled } : f)));
  }

  function removeFeed(url: string) {
    onFeedsChange(feeds.filter((f) => f.url !== url));
  }

  function addFeed() {
    const name = newFeed.name.trim();
    const url = newFeed.url.trim();
    if (!name || !url || !newFeed.country || feeds.some((f) => f.url === url)) return;
    onFeedsChange([
      ...feeds,
      {
        name,
        url,
        country: newFeed.country,
        language: "?",
        category: newFeed.category,
        fullTextFriendly: false,
        enabled: true,
      },
    ]);
    setNewFeed({ name: "", url: "", category: "Esteri", country: "" });
  }

  return (
    <>
      <div className="no-print fixed inset-0 bg-black/40 z-40" onClick={onClose} aria-hidden />
      <aside
        ref={panelRef}
        className="no-print fixed top-0 right-0 h-full w-full max-w-xl z-50 bg-[var(--paper-bg)] shadow-2xl flex flex-col border-l border-[var(--rule)] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Impostazioni"
        tabIndex={-1}
      >
        <div className="flex items-center justify-between p-5 border-b border-[var(--rule)] sticky top-0 bg-[var(--paper-bg)]">
          <h2 className="font-display font-bold text-2xl">Impostazioni</h2>
          <button onClick={onClose} aria-label="Chiudi" className="p-2 rounded hover:bg-black/5 dark:hover:bg-white/10">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-8">
          {/* --- Modello Ollama --- */}
          <section>
            <h3 className="font-sans text-xs uppercase tracking-widest font-semibold mb-3 flex items-center gap-2">
              <Cpu size={14} /> Modello Ollama
            </h3>
            {modelsError && (
              <p className="text-sm text-red-700 dark:text-red-400 mb-2">{modelsError}</p>
            )}
            <div className="flex gap-2">
              <select
                value={settings.model}
                onChange={(e) => onSettingsChange({ ...settings, model: e.target.value })}
                className="flex-1 border border-[var(--rule)] bg-transparent rounded px-3 py-2 font-sans text-sm"
              >
                {/* Preimpostati sempre disponibili in cima */}
                {PRESET_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m} (predefinito)
                  </option>
                ))}
                {models
                  .filter((m) => !PRESET_MODELS.includes(m.name))
                  .map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                      {m.details?.parameter_size ? ` — ${m.details.parameter_size}` : ""}
                    </option>
                  ))}
              </select>
              <button
                onClick={() => window.location.reload()}
                title="Ricarica modelli"
                className="border border-[var(--rule)] rounded px-3 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <RefreshCw size={14} className={loadingModels ? "animate-spin" : ""} />
              </button>
            </div>
            <p className="font-sans text-[11px] text-[var(--rule)] mt-2">
              Modelli installati rilevati: {models.length || (loadingModels ? "…" : 0)}. Se il menu è vuoto,
              verifica OLLAMA_HOST nell'ambiente del server.
            </p>
          </section>

          {/* --- Aspetto --- */}
          <section>
            <h3 className="font-sans text-xs uppercase tracking-widest font-semibold mb-3">
              Aspetto
            </h3>
            <label className="flex items-center gap-3 font-sans text-sm cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.darkMode}
                onChange={(e) => onSettingsChange({ ...settings, darkMode: e.target.checked })}
                aria-label="Attiva modalità scura"
              />
              <span>Modalità scura (meno affaticante per la vista)</span>
            </label>
            <p className="font-sans text-[11px] text-[var(--rule)] mt-2">
              Usa colori caldi a basso contrasto per la lettura prolungata. La preferenza viene salvata.
            </p>
          </section>

          {/* --- Selezione articoli --- */}
          <section>
            <h3 className="font-sans text-xs uppercase tracking-widest font-semibold mb-3">
              Selezione articoli
            </h3>
            <label className="block font-sans text-sm mb-1" htmlFor="ranking-mode">
              Ordine edizione
            </label>
            <select
              id="ranking-mode"
              value={settings.rankingMode ?? "date"}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  rankingMode: e.target.value === "relevance" ? "relevance" : "date",
                })
              }
              className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-2 font-sans text-sm"
            >
              <option value="date">Per data (comportamento attuale)</option>
              <option value="relevance">Per rilevanza (sperimentale)</option>
            </select>
            <p className="font-sans text-[11px] text-[var(--rule)] mt-2">
              “Per rilevanza” deduplica titoli simili, bilancia le fonti e mostra un punteggio. Se gli
              embedding non sono disponibili, usa il fallback euristico.
            </p>

            <label className="block font-sans text-sm mt-3 mb-1" htmlFor="ranking-interests">
              Interessi (opzionali, separati da virgola)
            </label>
            <input
              id="ranking-interests"
              type="text"
              value={(settings.interests ?? []).join(", ")}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  interests: e.target.value
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean)
                    .slice(0, 20),
                })
              }
              placeholder="es. Ucraina, inflazione, semiconduttori"
              className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-2 font-sans text-sm"
            />

            <label className="block font-sans text-sm mt-3 mb-1" htmlFor="embedding-model">
              Modello embedding Ollama
            </label>
            <input
              id="embedding-model"
              type="text"
              value={settings.embeddingModel ?? "qwen3-embedding:latest"}
              onChange={(e) =>
                onSettingsChange({ ...settings, embeddingModel: e.target.value.trim().slice(0, 128) })
              }
              placeholder="qwen3-embedding:latest"
              className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-2 font-sans text-sm"
            />
            <p className="font-sans text-[11px] text-[var(--rule)] mt-2">
              Usato solo con “Per rilevanza”. Default consigliato: <code>qwen3-embedding:latest</code>.
            </p>
          </section>

          {/* --- Nome giornale --- */}
          <section>
            <h3 className="font-sans text-xs uppercase tracking-widest font-semibold mb-3">Testata</h3>
            <input
              type="text"
              value={settings.paperName}
              onChange={(e) => onSettingsChange({ ...settings, paperName: e.target.value })}
              placeholder="Nome del giornale"
              className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-2 font-display text-lg"
            />
          </section>

          {/* --- Fonti RSS --- */}
          <section>
            <h3 className="font-sans text-xs uppercase tracking-widest font-semibold mb-3">
              Fonti RSS ({feeds.filter((f) => f.enabled !== false).length} attive su {feeds.length})
            </h3>
            <ul className="space-y-1.5">
              {feeds.map((f) => (
                <li
                  key={f.url}
                  className="flex items-center gap-2 border-b border-[var(--rule)]/50 pb-1.5"
                >
                  <input
                    type="checkbox"
                    checked={f.enabled !== false}
                    onChange={() => toggleFeed(f.url)}
                    aria-label={`Attiva ${f.name}`}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-sans text-sm font-medium truncate">{f.name}</p>
                    <p className="font-sans text-[10px] text-[var(--rule)] truncate">
                      {f.category} · {f.language.toUpperCase()} ·{" "}
                      {f.fullTextFriendly ? "testo integrale" : "solo RSS"}
                    </p>
                  </div>
                  <button
                    onClick={() => removeFeed(f.url)}
                    aria-label={`Rimuovi ${f.name}`}
                    className="p-1 text-[var(--rule)] hover:text-red-600"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>

            {/* Aggiungi nuova fonte */}
            <div className="mt-4 space-y-2">
              <p className="font-sans text-xs font-semibold uppercase tracking-wider">Aggiungi fonte</p>
              <input
                type="text"
                placeholder="Nome testata"
                value={newFeed.name}
                onChange={(e) => setNewFeed({ ...newFeed, name: e.target.value })}
                className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-1.5 font-sans text-sm"
              />
              <input
                type="url"
                placeholder="URL del feed RSS"
                value={newFeed.url}
                onChange={(e) => setNewFeed({ ...newFeed, url: e.target.value })}
                className="w-full border border-[var(--rule)] bg-transparent rounded px-3 py-1.5 font-sans text-sm"
              />
              <div className="flex gap-2">
                <select
                  value={newFeed.country}
                  onChange={(e) => setNewFeed({ ...newFeed, country: e.target.value })}
                  aria-label="Paese della fonte"
                  className="flex-1 border border-[var(--rule)] bg-transparent rounded px-3 py-1.5 font-sans text-sm"
                >
                  <option value="">Seleziona paese</option>
                  {COUNTRIES.map((country) => <option key={country}>{country}</option>)}
                </select>
                <select
                  value={newFeed.category}
                  onChange={(e) => setNewFeed({ ...newFeed, category: e.target.value })}
                  className="flex-1 border border-[var(--rule)] bg-transparent rounded px-3 py-1.5 font-sans text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  onClick={addFeed}
                  disabled={!newFeed.name.trim() || !newFeed.url.trim() || !newFeed.country}
                  className="inline-flex items-center gap-1 border border-[var(--rule)] rounded px-3 py-1.5 font-sans text-sm hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <Plus size={14} /> Aggiungi
                </button>
              </div>
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}
