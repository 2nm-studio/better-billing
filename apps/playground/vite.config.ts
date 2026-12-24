import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { apiServer } from './api-server.js'
import { pdfServer } from './pdf-server.js'

export default defineConfig({
  // PGlite charge son WebAssembly à côté de son code : Vite ne doit pas le déplacer.
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  plugins: [react(), pdfServer(), apiServer()],
})
