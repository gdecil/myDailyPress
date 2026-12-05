import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Inter, Lora, Playfair_Display } from "next/font/google";
import SavedArticlesProvider from "@/components/SavedArticlesProvider";
import "./globals.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});

const lora = Lora({
  subsets: ["latin"],
  variable: "--font-lora",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MyDailyPress — Il tuo quotidiano internazionale",
  description:
    "Quotidiano digitale personalizzato: notizie dai principali journal internazionali, tradotte e impaginate con Ollama.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body className={`${playfair.variable} ${lora.variable} ${inter.variable}`}>
        <SavedArticlesProvider>{children}</SavedArticlesProvider>
      </body>
    </html>
  );
}
