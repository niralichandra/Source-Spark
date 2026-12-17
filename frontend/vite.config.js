import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward API calls to the backend during development, so no CORS setup is needed locally.
    // Set VITE_PROXY_TARGET if your API runs somewhere other than http://localhost:5000.
    proxy: {
      '/api': process.env.VITE_PROXY_TARGET || 'http://localhost:5000',
    },
  },
})
