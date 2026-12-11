/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Sora', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        eco: {
          50: '#f0fdf7', 100: '#dcfce9', 200: '#bbf7d6', 300: '#86efc0',
          400: '#4ade9b', 500: '#22c58a', 600: '#16a06d', 700: '#158060',
          800: '#166a51', 900: '#14503f', 950: '#04241c',
        },
        tealx: { 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488' },
        amberx: { 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b' },
      },
      borderRadius: { '2xl': '1.25rem' },
      keyframes: {
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(14px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        popIn: { '0%': { opacity: '0', transform: 'scale(.92)' }, '100%': { opacity: '1', transform: 'scale(1)' } },
        scan: { '0%': { top: '0%' }, '100%': { top: '100%' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pulseGlow: { '0%,100%': { opacity: '.55' }, '50%': { opacity: '1' } },
      },
      animation: {
        fadeUp: 'fadeUp .5s cubic-bezier(.2,.7,.3,1) both',
        popIn: 'popIn .35s cubic-bezier(.2,.7,.3,1) both',
        scan: 'scan 1.6s ease-in-out infinite alternate',
        shimmer: 'shimmer 1.4s infinite',
        pulseGlow: 'pulseGlow 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
