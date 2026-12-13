import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'chrome116',
    modulePreload: false,
    rollupOptions: {
      input: { index: 'index.html', 'google-worker': 'src/google-worker.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
})
