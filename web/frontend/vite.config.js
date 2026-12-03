import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  server: {
    // dev без Docker: API (PORT=4000) проксируется на тот же origin, как это делает Nginx в Docker
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        // SSE /api/events — без укороченного таймаута прокси
        timeout: 0,
        proxyTimeout: 0,
      },
    },
  },
})
