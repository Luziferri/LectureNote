import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('./src/renderer'),
  base: './',
  plugins: [react()],
  css: {
    postcss: {
      plugins: [tailwindcss({ config: here('./tailwind.config.js') }), autoprefixer()],
    },
  },
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    target: 'chrome120',
  },
  server: { port: 5173, strictPort: true },
});
