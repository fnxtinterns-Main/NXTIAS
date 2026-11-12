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
          950: '#380f1a', // Rich Royal Maroon
          DEFAULT: '#520d1b',
        },
        ivory: {
          50: '#ffffff',
          100: '#fdfcf9',
          200: '#faf7f2', // Warm Ivory Base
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
          400: '#d4af37', // Royal Antique Gold
          500: '#c49a26',
          600: '#aa7c1d',
          700: '#855b1b',
          800: '#6f4a1c',
          900: '#5e3e1c',
          DEFAULT: '#d4af37',
        },
        saffron: {
          50: '#fff8f0',
          100: '#ffeed9',
          200: '#ffdcb3',
          300: '#ffc182',
          400: '#ff9c47',
          500: '#ff7722', // Patriotic Tiranga Saffron Pop
          600: '#f05b11',
          700: '#c7420c',
          800: '#9e3512',
          DEFAULT: '#ff7722',
        },
      },
      fontFamily: {
        serif: ['var(--font-cinzel)', 'Georgia', 'serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'gold-gradient': 'linear-gradient(135deg, #f5efd3 0%, #d4af37 50%, #aa7c1d 100%)',
        'maroon-gradient': 'linear-gradient(180deg, #380f1a 0%, #520d1b 50%, #290812 100%)',
      }
    },
  },
  plugins: [],
};
export default config;
