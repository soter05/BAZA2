/** @type {import('tailwind.config')} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        tg: {
          bg: '#0e1621',
          panel: '#17212b',
          raised: '#202b38',
          bubbleIn: '#182533',
          bubbleOut: '#2b5278',
          accent: '#64b5ef',
          accentDown: '#5288c1',
          text: '#f5f5f5',
          muted: '#7d8e9e',
          divider: '#101921',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
