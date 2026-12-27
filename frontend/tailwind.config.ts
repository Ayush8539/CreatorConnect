import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Geist Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Geist Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        bg: "var(--cc-bg)",
        surface: {
          DEFAULT: "var(--cc-surface)",
          raised: "var(--cc-surface-raised)",
          muted: "var(--cc-surface-muted)",
        },
        border: {
          DEFAULT: "var(--cc-border)",
          strong: "var(--cc-border-strong)",
        },
        text: {
          primary: "var(--cc-text-primary)",
          secondary: "var(--cc-text-secondary)",
          muted: "var(--cc-text-muted)",
        },
        accent: {
          DEFAULT: "var(--cc-accent)",
          fg: "var(--cc-accent-fg)",
          hover: "var(--cc-accent-hover)",
          soft: "var(--cc-accent-soft)",
          text: "var(--cc-accent-text)",
        },
        status: {
          success: "var(--cc-success-text)",
          "success-bg": "var(--cc-success-bg)",
          "success-border": "var(--cc-success-border)",
          warning: "var(--cc-warning-text)",
          "warning-bg": "var(--cc-warning-bg)",
          "warning-border": "var(--cc-warning-border)",
          danger: "var(--cc-danger-text)",
          "danger-bg": "var(--cc-danger-bg)",
          "danger-border": "var(--cc-danger-border)",
          info: "var(--cc-info-text)",
          "info-bg": "var(--cc-info-bg)",
          "info-border": "var(--cc-info-border)",
          violet: "var(--cc-violet-text)",
          "violet-bg": "var(--cc-violet-bg)",
          "violet-border": "var(--cc-violet-border)",
        },
      },
      borderRadius: {
        sm: "8px",
        md: "12px",
        lg: "16px",
        window: "22px",
        panel: "32px",
      },
      boxShadow: {
        halo: "0 0 0 8px var(--cc-halo)",
        card: "0 1px 2px var(--cc-shadow)",
        popover: "0 12px 32px -8px var(--cc-shadow-strong)",
      },
      keyframes: {
        marquee: {
          "0%": { transform: "translate3d(0, 0, 0)" },
          "100%": { transform: "translate3d(-50%, 0, 0)" },
        },
        wiggle: {
          "0%, 100%": { transform: "rotate(0deg)" },
          "25%": { transform: "rotate(12deg)" },
          "50%": { transform: "rotate(-10deg)" },
          "75%": { transform: "rotate(6deg)" },
        },
      },
      animation: {
        marquee: "marquee 34s linear infinite",
        wiggle: "wiggle 400ms ease-in-out",
      },
    },
  },
  plugins: [],
};

export default config;
