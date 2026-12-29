/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        kayo: {
          blue: '#0F4C81',
          royal: '#1D4ED8',
          sky: '#3B82F6',
          ice: '#EFF6FF',
          ink: '#0A0F1C',
          slate: '#111827',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Ethiopic', 'Noto Sans Arabic', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 4px 20px -2px rgba(15, 76, 129, 0.08), 0 1px 4px rgba(0, 0, 0, 0.04)',
        cardHover: '0 12px 30px -6px rgba(15, 76, 129, 0.16), 0 4px 10px rgba(0, 0, 0, 0.06)',
      },
    },
  },
  plugins: [],
};
