import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// VITE_BASE : chemin de déploiement GitHub Pages, ex. "/zob-zik/" (défaut "/").
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: {
    // Les paquets à part : ils changent rarement, le navigateur les garde d'une mise à jour du site à l'autre.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'paquets', test: /node_modules/ }] } } },
  },
});
