/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'sans-serif'],
      },
      colors: {
        'brand-bg': 'var(--brand-bg)',
        'brand-accent': 'var(--brand-accent)',
        'brand-success': 'var(--brand-success)',
        'brand-warning': 'var(--brand-warning)',
      },
    },
  },
  plugins: [],
}
