import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { licences } from './outils/licences.ts'

export default defineConfig({
  base: './',
  plugins: [react(), licences()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
})
