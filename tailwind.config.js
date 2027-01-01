const BLUE = {
  50: '#eef6ff', 100: '#d9eaff', 200: '#b6d6fd', 300: '#84bbf9', 400: '#5aa5f5', 500: '#1f7ae0',
  600: '#0f5fbf', 700: '#0b4a96', 800: '#0c3f7b', 900: '#0d3563',
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Figtree', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'Figtree', 'system-ui', 'sans-serif'],
      },
      colors: {
        // El azul del logo. Reemplaza al índigo de Tailwind: las clases
        // indigo-* de toda la app salen de aquí
        brand:  BLUE,
        indigo: BLUE,
      },
    },
  },
  plugins: [],
}
