/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#047857',
          hover: '#065f46',
          light: '#059669',
          soft: '#ecfdf5',
          border: '#a7f3d0',
        },
        navy: {
          950: '#05070D',
          900: '#0B1220',
          800: '#141E33',
          700: '#1F2E4D',
        },
        gain: {
          DEFAULT: '#047857',
          dark: '#10b981',
          bg: 'rgba(4, 120, 87, 0.08)',
        },
        loss: {
          DEFAULT: '#dc2626',
          dark: '#ef4444',
          bg: 'rgba(220, 38, 38, 0.08)',
        },
        amberNeutral: '#b45309',
        glow: {
          blue: '#047857',
          purple: '#7C5CFC',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Courier New', 'monospace'],
      }
    },
  },
  plugins: [],
}
