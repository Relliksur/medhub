import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Duas páginas: o CRM (/) e o Canvas Continuum (/continuum/), cada uma com o seu código e o seu CSS.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        continuum: fileURLToPath(new URL('./continuum/index.html', import.meta.url)),
      },
    },
  },
  // Desenvolvimento: `npm run dev` (porta do Vite) repassa a API para o Worker local
  // (`cd api && npm run dev`, porta 8787). Em produção o próprio Worker serve o site e a API.
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/functions': 'http://127.0.0.1:8787',
    },
  },
});
