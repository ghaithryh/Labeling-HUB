/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require('./src/theme/preset.cjs')],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  plugins: [],
};
