import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Relative base so the build also works when opened from a sub-path or file system.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../site-dist',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
  server: { port: 5180 },
})
