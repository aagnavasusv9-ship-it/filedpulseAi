import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(async ({ command, mode }) => {
  // Stops Cloudflare from replacing a working site with one that cannot connect.
  if (process.env.WORKERS_CI && !(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error('Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Cloudflare > Settings > Build > Build variables and secrets')
  }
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
  // Small files stay separate: the security rules in public/_headers block fonts built into the CSS.
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    // Caches the app itself so surveyors can open it with no signal.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/^\/privacy/, /^\/terms/],
      },
      manifest: {
        id: '/',
        name: 'FieldPulse AI',
        short_name: 'FieldPulse',
        description: 'Record field interviews, even without signal.',
        start_url: '/',
        display: 'standalone',
        background_color: '#f3f6f4',
        theme_color: '#0b5a46',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
}
