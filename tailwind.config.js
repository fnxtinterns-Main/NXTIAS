/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./frontend/templates/**/*.html",
    "./frontend/static/js/**/*.js",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--color-canvas)",
        topbar: "var(--color-topbar)",
        background: "var(--color-background)",
        secondary: "var(--color-secondary)",
        "secondary-hover": "var(--color-secondary-hover)",
        accent: "var(--color-accent)",
        "accent-hover": "var(--color-accent-hover)",
        highlight: "var(--color-highlight)",
        crimson: "var(--color-crimson)",
        "crimson-hover": "var(--color-crimson-hover)",
        body: "var(--color-text)",
        muted: "var(--color-muted)",
        line: "var(--color-border)",
        "surface-hover": "var(--color-surface-hover)",
        "on-secondary": "var(--color-on-secondary)",
        "on-secondary-muted": "var(--color-on-secondary-muted)",
        "on-secondary-divider": "var(--color-divider-on-secondary)",
        success: "var(--color-success)",
        error: "var(--color-error)",
        "success-bg": "var(--color-success-bg)",
        "error-bg": "var(--color-error-bg)",
      },
      fontFamily: {
        display: ["Playfair Display", "Georgia", "serif"],
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
