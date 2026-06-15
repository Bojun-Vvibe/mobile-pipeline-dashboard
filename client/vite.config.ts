import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Demo build is published to GitHub Pages under an unknown repo sub-path,
  // so use relative asset URLs (the dashboard is a single-page app with no
  // client-side routing, which makes a relative base safe).
  base: mode === 'demo' ? './' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
}))
