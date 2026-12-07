import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// 所有网易云 API 请求都走 /api 前缀，由 Vite 代理到本地 3000 端口。
// 这样做的好处：前端与 API 同源 —— 没有 CORS、cookie（登录态）直接生效。
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const apiTarget = env.NCM_API_TARGET || 'http://127.0.0.1:3000'

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: false,
      allowedHosts: ['.trycloudflare.com'],
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1500,
    },
  }
})
