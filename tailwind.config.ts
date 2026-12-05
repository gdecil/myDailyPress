import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Carta stampata
        paper: {
          DEFAULT: "#FAF9F6", // avorio / panna
          dark: "#1C1A17", // modalità lettura scura (sfondo)
          darker: "#14120F",
        },
        ink: {
          DEFAULT: "#1A1A1A",
          soft: "#3D3A34",
          faint: "#6B675E",
        },
        rule: "#C9C4B8", // filetti 1px
      },
      fontFamily: {
        display: ["var(--font-playfair)", "Georgia", "serif"],
        serif: ["var(--font-lora)", "Georgia", "serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
