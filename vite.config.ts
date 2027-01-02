import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import config from './compte.config.json' with { type: 'json' }
import { licences } from './outils/licences.ts'

// Service des comptes. L'adresse et la clé « publishable » sont publiques par nature ; une clé secrète ne doit jamais être mise ici.
// Sans adresse, le compte n'apparaît pas dans l'application.
const compte = { url: process.env.COMPTE_URL ?? config.url, cle: process.env.COMPTE_CLE ?? config.cle }

export default defineConfig({
  base: './',
  define: { __COMPTE__: JSON.stringify(compte) },
  plugins: [react(), licences(), {
    name: 'autoriser-le-service-des-comptes',
    transformIndexHtml: (html) => (compte.url ? html.replace("connect-src 'self'", `connect-src 'self' ${new URL(compte.url).origin}`) : html),
  }],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
})
