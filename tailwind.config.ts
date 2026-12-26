import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "IBM Plex Sans Thai",
          "Plus Jakarta Sans",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      colors: {
        canvas: "var(--tw-canvas)",
        surface: {
          DEFAULT: "var(--tw-surface)",
          muted: "var(--tw-surface-muted)",
          elevated: "var(--tw-surface-elevated)",
        },
        border: {
          DEFAULT: "var(--tw-border)",
          strong: "var(--tw-border-strong)",
        },
        ink: {
          DEFAULT: "var(--tw-ink)",
          secondary: "var(--tw-ink-secondary)",
          muted: "var(--tw-ink-muted)",
        },
        brand: {
          DEFAULT: "#0D9488",
          hover: "#0F766E",
          light: "#14B8A6",
          soft: "var(--tw-brand-soft)",
          border: "var(--tw-brand-border)",
          50: "#F0FDFA",
          100: "#CCFBF1",
          200: "#99F6E4",
          300: "#5EEAD4",
          400: "#2DD4BF",
          500: "#14B8A6",
          600: "#0D9488",
          700: "#0F766E",
          800: "#115E59",
          900: "#134E4A",
          950: "#042F2E",
        },
        accent: {
          gem: "#D97706",
          "gem-soft": "var(--tw-gem-soft)",
          expert: "#0284C7",
          "expert-soft": "var(--tw-expert-soft)",
          citation: "#059669",
          "citation-soft": "var(--tw-citation-soft)",
          danger: "#DC2626",
          "danger-soft": "var(--tw-danger-soft)",
        },
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(15 23 42 / 0.05), 0 1px 3px 0 rgb(15 23 42 / 0.04)",
        "card-hover": "0 8px 24px -6px rgb(15 23 42 / 0.10), 0 2px 6px -2px rgb(15 23 42 / 0.05)",
      },
    },
  },
  plugins: [],
};

export default config;
