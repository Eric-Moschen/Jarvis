import path from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// O modo local continua usando o backend próprio. O build padrão usa Supabase + API Jarvis.
function backendAdapters(local: boolean): Plugin {
  const adapters: Record<string, string> = local
    ? { '1dollar-auth': 'auth.ts', '1dollar-db': 'db.ts', '1dollar-storage': 'storage.ts', '1dollar-ai': 'ai.ts' }
    : { '1dollar-auth': 'auth.ts', '1dollar-db': 'db.ts', '1dollar-storage': 'storage.ts', '1dollar-ai': 'ai.ts' }
  const root = local ? 'local' : 'production'
  return {
    name: 'jarvis-backend-adapters',
    enforce: 'pre',
    resolveId(source, importer) {
      const name = source.split('/').pop()?.replace(/\.ts$/, '') ?? ''
      if (!adapters[name] || !importer || importer.includes(`${path.sep}${root}${path.sep}`) || importer.includes(`/src/${root}/`)) return null
      return path.resolve(process.cwd(), 'src', root, adapters[name])
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const local = mode === 'servidor' || env.VITE_BACKEND === 'local'
  const api = env.JARVIS_SERVER ?? 'http://127.0.0.1:3333'
  return {
    plugins: [backendAdapters(local), react(), tailwindcss()],
    server: {
      host: true,
      ...(local ? { proxy: { '/api': { target: api, changeOrigin: false } } } : {}),
    },
  }
})
