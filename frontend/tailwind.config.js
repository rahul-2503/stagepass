/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Cormorant Garamond"', 'Didot', '"Times New Roman"', 'serif'],
        serif: ['"Cormorant Garamond"', 'Didot', '"Times New Roman"', 'serif'],
      },
      colors: {
        alabaster: '#FAF9F6',
        stonewarm: '#F2EFE9',
        obsidian: '#0F0F0F',
        brass: '#B89B5E',
        hairline: '#E4DFD6',
      },
    },
  },
  plugins: [],
};
