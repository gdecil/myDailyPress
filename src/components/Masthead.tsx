"use client";

import { Moon, Settings, Sun } from "lucide-react";

interface MastheadProps {
  paperName: string;
  editionNumber: number;
  model: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenSettings: () => void;
}

/** Data corrente formattata in italiano, stile testata di quotidiano. */
function formatDateIt(d: Date): string {
  return d.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function Masthead({
  paperName,
  editionNumber,
  model,
  darkMode,
  onToggleDark,
  onOpenSettings,
}: MastheadProps) {
  const today = new Date();
  return (
    <header className="print-stack border-b-2 border-[var(--ink)] pb-3 mb-1">
      {/* Riga superiore: data | modello | azioni */}
      <div className="flex items-center justify-between font-sans text-[11px] uppercase tracking-widest text-[var(--rule)] py-1 rule-thin border-b-0">
        <span className="capitalize">{formatDateIt(today)}</span>
        <span className="hidden sm:inline truncate max-w-[45%]" title={model}>
          Modello: {model}
        </span>
        <div className="flex items-center gap-2 no-print">
          <button
            onClick={onToggleDark}
            aria-label={darkMode ? "Modalità chiara" : "Modalità scura"}
            className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            {darkMode ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            onClick={onOpenSettings}
            aria-label="Impostazioni"
            className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center gap-1"
          >
            <Settings size={15} />
            <span className="hidden md:inline">Impostazioni</span>
          </button>
        </div>
      </div>

      {/* Nome del giornale */}
      <h1 className="font-display text-center text-5xl md:text-7xl font-black tracking-tight py-4 select-none">
        {paperName}
      </h1>

      {/* Riga inferiore: edizione */}
      <div className="rule-double border-b-0 pt-1 flex justify-between items-center font-sans text-[11px] uppercase tracking-widest">
        <span>Anno I — N° {editionNumber}</span>
        <span className="hidden sm:inline">Quotidiano internazionale · Edizione digitale</span>
        <span>Edizione digitale</span>
      </div>
    </header>
  );
}
