/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["'Inter Variable'", "'Inter'", "system-ui", "-apple-system", "sans-serif"],
      },
      colors: {
        bg: "var(--qb-bg)",
        surface: "var(--qb-surface)",
        panel: "var(--qb-panel)",
        border: "var(--qb-border)",
        ink: "var(--qb-text)",
        secondary: "var(--qb-secondary)",
        muted: "var(--qb-muted)",
        accent: {
          DEFAULT: "var(--qb-accent)",
          hover: "var(--qb-accent-hover)",
          pressed: "var(--qb-accent-pressed)",
          text: "var(--qb-accent-text)",
          tint: "var(--qb-accent-tint)",
          on: "var(--qb-on-accent)",
        },
        success: {
          DEFAULT: "var(--qb-success)",
          bg: "var(--qb-success-bg)",
        },
        warning: {
          DEFAULT: "var(--qb-warning)",
          text: "var(--qb-warning-text)",
          bg: "var(--qb-warning-bg)",
        },
      },
      borderRadius: {
        card: "12px",
        control: "8px",
      },
      fontSize: {
        xs: ["12px", { lineHeight: "16px" }],
        sm: ["14px", { lineHeight: "20px" }],
        base: ["16px", { lineHeight: "24px" }],
        xl: ["20px", { lineHeight: "28px" }],
        "2xl": ["28px", { lineHeight: "34px" }],
        "4xl": ["44px", { lineHeight: "48px" }],
      },
    },
  },
  plugins: [],
};
