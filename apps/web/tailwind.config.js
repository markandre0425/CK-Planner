import { fileURLToPath } from 'node:url';

const fromHere = (rel) => fileURLToPath(new URL(rel, import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    fromHere('./index.html'),
    fromHere('./src/**/*.{js,ts,jsx,tsx}'),
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};
