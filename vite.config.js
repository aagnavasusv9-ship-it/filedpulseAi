import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(async ({ command, mode }) => {
  if (mode === 'demo') {
    if (command !== 'serve') throw new Error('The demo is for this PC only and cannot be built for the web')
    const { startDemo } = await import('./demo/server.js')
    // Replaces the values in .env, so the demo cannot reach the real project.
    process.env.VITE_SUPABASE_URL = await startDemo()
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_demo'
  }
  return config
})

const config = {
  plugins: [
    react(),
    // Caches the app itself so surveyors can open it with no signal.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallbackDenylist: [/^\/privacy/, /^\/terms/],
      },
      manifest: {
        name: 'FieldPulse AI',
        short_name: 'FieldPulse',
        description: 'Record field interviews, even without signal.',
        start_url: '/',
        display: 'standalone',
        background_color: '#0f172a',
        theme_color: '#0f172a',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
}
