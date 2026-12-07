import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#eef4fb", 100: "#d6e4f5", 500: "#2f6db5", 600: "#24589a", 700: "#1d477c", 900: "#13294a" },
        income: { 50: "#ecfdf3", 600: "#15803d", 700: "#166534" },
        expense: { 50: "#fef2f2", 600: "#dc2626", 700: "#b91c1c" },
      },
    },
  },
  plugins: [],
} satisfies Config;
