import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        brand: {
          50: "#f4f3ff",
          100: "#ebe9fe",
          200: "#d9d6fe",
          300: "#bcb5fd",
          400: "#9b8afb",
          500: "#7c5cf6",
          600: "#6a3ded",
          700: "#5b2dd8",
          800: "#4b26b3",
          900: "#3f2291",
        },
      },
      boxShadow: {
        premium: "0 1px 2px 0 rgb(0 0 0 / 0.04), 0 8px 24px -8px rgb(24 24 27 / 0.10)",
        "premium-lg": "0 2px 4px 0 rgb(0 0 0 / 0.04), 0 16px 40px -12px rgb(24 24 27 / 0.16)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "scale-in": { from: { opacity: "0", transform: "scale(0.96)" }, to: { opacity: "1", transform: "scale(1)" } },
      },
      animation: {
        "fade-in": "fade-in 150ms ease-out",
        "scale-in": "scale-in 150ms ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
