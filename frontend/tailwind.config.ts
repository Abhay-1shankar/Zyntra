import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        workspace: {
          canvas: "#0B0B0C",
          panel: "#121214",
          hover: "#1C1C1F",
          divider: "#222226",
        },
        accent: {
          amber: "#FCD535",
          "amber-hover": "#E5BE2B",
        },
        trade: {
          buy: "#0ECB81",
          "buy-hover": "#0CA96C",
          sell: "#F6465D",
          "sell-hover": "#D8384E",
        },
        fg: {
          primary: "#F4F4F5",
          secondary: "#A1A1AA",
          muted: "#71717A",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "-apple-system",
          "BlinkMacSystemFont",
          "system-ui",
          "sans-serif",
        ],
        serif: [
          "var(--font-serif)",
          "Newsreader",
          "Georgia",
          "Cambria",
          "serif",
        ],
        mono: [
          "var(--font-mono)",
          "IBM Plex Mono",
          "monospace",
        ],
      },
      borderRadius: {
        none: "0px",
        sm: "2px",
        md: "4px",
      },
    },
  },
  plugins: [],
};

export default config;
