import path from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Modo local ("npm run dev:local"): troca login, banco, arquivos e IA da 1dollar
// pelos de src/local, que falam com o servidor próprio da pasta server/ (SQLite ou PostgreSQL).
function backendLocal(): Plugin {
  const troca: Record<string, string> = {
    '1dollar-auth': 'auth.ts',
    '1dollar-db': 'db.ts',
    '1dollar-storage': 'storage.ts',
    '1dollar-ai': 'ai.ts',
  }
  return {
    name: 'jarvis-backend-local',
    enforce: 'pre',
    resolveId(fonte, importador) {
      const nome = fonte.split('/').pop()?.replace(/\.ts$/, '') ?? ''
      if (!troca[nome] || !importador || importador.includes(`${path.sep}local${path.sep}`) || importador.includes('/src/local/')) return null
      return path.resolve(process.cwd(), 'src/local', troca[nome])
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // O Vite não aceita "local" como nome de modo (conflita com os arquivos .env.local), por isso o modo se chama "servidor".
  const local = mode === 'servidor' || env.VITE_BACKEND === 'local'
  const api = env.JARVIS_SERVER ?? 'http://127.0.0.1:3333'
  return {
    plugins: [...(local ? [backendLocal()] : []), react(), tailwindcss()],
    server: {
      host: true,
      ...(local ? { proxy: { '/api': { target: api, changeOrigin: false } } } : {}),
    },
  }
})
