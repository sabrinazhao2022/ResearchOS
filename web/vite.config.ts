import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    cors: { origin: /^https?:\/\/(localhost|127\.0\.0\.1):517[0-9]$/ },
    proxy: {
      '/zotero-local': {
        target: 'http://127.0.0.1:23119',
        changeOrigin: true,
        configure: (proxyServer) => {
          proxyServer.on('proxyReq', (proxyRequest) => {
            proxyRequest.removeHeader('origin')
            proxyRequest.removeHeader('user-agent')
          })
        },
        rewrite: (path) => path.replace(/^\/zotero-local/, '/api'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    restoreMocks: true,
  },
})
