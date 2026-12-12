/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: '#17233d',
        mist: '#f5f7fb',
        brand: {
          50: '#eff6ff',
          100: '#dbeafe',
          500: '#4378f5',
          600: '#3267e9',
          700: '#2855cb'
        }
      },
      boxShadow: {
        card: '0 12px 40px rgba(28, 48, 86, 0.06)'
      }
    }
  },
  plugins: []
};
