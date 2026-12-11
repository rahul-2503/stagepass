/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        editorial: {
          white: '#FFFFFF',
          sand: '#F7F4EF',
          stone: '#EAE4DA',
          ink: '#171717',
          muted: '#5C5B57',
          sky: '#1E88C7',
          skyDeep: '#156EA6',
          skySoft: '#7DC3EA',
          orange: '#EE4D1E',
          orangeHover: '#D84014',
          forest: '#2E5B29',
          leaf: '#558138',
          leafLight: '#8BB24C',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
