import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    base: env.VITE_BASE_PATH || '/',
    build: { rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'runtime', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
      { name: 'cloud', test: /node_modules[\\/]@supabase[\\/]/ },
      { name: 'validation', test: /node_modules[\\/]zod[\\/]/ },
      { name: 'cache', test: /node_modules[\\/]dexie[\\/]/ },
    ] } } } },
    plugins: [react(), tailwind(), {
      name: 'offline-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter(name => !name.endsWith('.map'))
        const entryPoint = Object.values(bundle).find(output => output.type === 'chunk' && output.isEntry)
        if (!entryPoint) this.error('Missing JavaScript entry for the offline shell')
        const version = createHash('sha256')
          .update(files.sort().join('|'))
          .update(readFileSync('src/worker.js'))
          .update(readFileSync('index.html'))
          .update(readFileSync('public/manifest.webmanifest'))
          .digest('hex').slice(0, 16)
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/worker.js', 'utf8')
          .replace('__VERSION__', version)
          .replace('__ENTRY__', entryPoint.fileName)
          .replace('/* PRECACHE */ []', JSON.stringify([...new Set(['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', ...files])])) })
      },
    }],
  }
})
