import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        maroon: {
          50: '#fcf3f4',
          100: '#f8e4e7',
          200: '#f1cbd2',
          300: '#e4a7b3',
          400: '#d2788c',
          500: '#bd4e67',
          600: '#a33951',
          700: '#862c41',
          800: '#702738',
          900: '#5e2331',
          950: '#35060f',
          DEFAULT: '#520d1b',
        },
        ivory: {
          50: '#ffffff',
          100: '#fdfcf9',
          200: '#faf7f2',
          300: '#f3eeea',
          400: '#ede6de',
          500: '#e1d7cb',
          DEFAULT: '#faf7f2',
        },
        gold: {
          50: '#fbf9ee',
          100: '#f5efd3',
          200: '#ebdcaa',
          300: '#dfc37a',
          400: '#d4af37',
          500: '#c49a26',
          600: '#aa7c1d',
          DEFAULT: '#d4af37',
        },
        saffron: {
          500: '#ff7722',
          600: '#ea580c',
          DEFAULT: '#ff7722',
        },
      },
      fontFamily: {
        serif: ['Georgia', 'Cambria', 'Times New Roman', 'serif'],
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
export default config;
