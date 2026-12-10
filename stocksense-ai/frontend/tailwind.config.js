/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#0A1018',
          card: '#111B27',
          border: '#233141',
        },
        teal: {
          DEFAULT: '#68E0BD',
          light: '#9BEED5',
        },
        accent: {
          blue: '#0F3460',
        },
        success: '#68E0BD',
        danger: '#FF8D9A',
        muted: '#96A6B9',
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
}
