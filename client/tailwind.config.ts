import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      boxShadow: {
        glow: '0 0 45px rgba(56, 189, 248, 0.35)'
      },
      colors: {
        brand: {
          400: '#38bdf8',
          500: '#0ea5e9'
        }
      }
    }
  },
  plugins: []
} satisfies Config;
