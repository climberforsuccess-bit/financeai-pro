import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { readFileSync, writeFileSync } from 'fs'
import { VitePWA } from 'vite-plugin-pwa'

// Search Console: /privacy y /terms servían el index.html con canonical a la
// raíz y Google las marcaba duplicadas. Generamos copias estáticas con su
// propio canonical/título; vercel.json reescribe /privacy→/privacy.html.
function legalPagesCanonical() {
  const pages = [
    {
      file: 'privacy.html',
      url: 'https://climberforsuccess.online/privacy',
      title: 'Política de privacidad — FinanceAI Pro',
      description:
        'Cómo FinanceAI Pro trata tus datos: sin conectar tu banco, nunca guarda ni mueve tu dinero, y puedes exportar o borrar tu cuenta cuando quieras.',
    },
    {
      file: 'terms.html',
      url: 'https://climberforsuccess.online/terms',
      title: 'Términos del servicio — FinanceAI Pro',
      description:
        'Términos de FinanceAI Pro: planes Gratis y Pro, precio de fundador, renovación, cancelación y reembolsos.',
    },
  ]
  return {
    name: 'legal-pages-canonical',
    closeBundle() {
      const dist = resolve(__dirname, 'dist')
      const index = readFileSync(resolve(dist, 'index.html'), 'utf-8')
      for (const page of pages) {
        const html = index
          .replace(
            '<link rel="canonical" href="https://climberforsuccess.online/" />',
            `<link rel="canonical" href="${page.url}" />`,
          )
          .replace(
            '<meta property="og:url" content="https://climberforsuccess.online/" />',
            `<meta property="og:url" content="${page.url}" />`,
          )
          .replace(/<title>[^<]*<\/title>/, `<title>${page.title}</title>`)
          .replace(
            /(<meta\s+name="description"\s+content=")[^"]*(")/,
            `$1${page.description}$2`,
          )
        writeFileSync(resolve(dist, page.file), html)
      }
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    legalPagesCanonical(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'FinanceAI Pro',
        short_name: 'FinanceAI',
        description: 'Toma el control de tus finanzas con IA',
        theme_color: '#081426',
        background_color: '#081426',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json}'],
        cleanupOutdatedCaches: true,
        // Never cache API responses: they carry authenticated financial data.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\/api\/.*/,
            handler: 'NetworkOnly',
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  }
})
