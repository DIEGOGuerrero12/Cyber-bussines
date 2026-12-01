import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [tailwindcss(), {
    name: 'yoltlalli-pwa',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const publicAssets = ['offline.html', 'manifest.webmanifest', 'favicon-transparente.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'logo-yoltlalli.png', 'portada-yoltlalli.jpg', 'portada.jpg', 'bosque.jpg', 'rio.jpg', 'humedal.jpg']
        const initialAssets = Object.entries(bundle)
          .filter(([name, asset]) => name !== 'index.html' && (asset.type !== 'chunk' || !asset.isDynamicEntry))
          .map(([name]) => name)
        const precache = [...initialAssets, ...publicAssets].sort()
        const worker = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8')
        const manifest = JSON.stringify(precache)
        const version = createHash('sha256')
        for (const path of publicAssets) {
          version.update(readFileSync(new URL('./public/' + path, import.meta.url)))
        }
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker
          .replace('__BUILD__', version.update(worker).update(manifest).digest('hex').slice(0, 16))
          .replace('/* precache */ []', manifest) })
      },
    },
  }],
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'], react: ['react', 'react-dom'] } } } },
})
