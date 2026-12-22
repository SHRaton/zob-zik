import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// VITE_BASE : chemin de déploiement GitHub Pages, ex. "/zob-zik/" (défaut "/").
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
