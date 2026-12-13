// 启动网易云 API 服务（本地 3000 端口）。
// 只在本机监听：这是个人学习用途的本地代理，不对外暴露。
import { createRequire } from 'node:module'

process.env.PORT = process.env.PORT || '3000'
process.env.HOST = process.env.HOST || '127.0.0.1'

const require = createRequire(import.meta.url)

function redactSensitiveLog(value) {
  if (typeof value !== 'string') return value
  return value
    .replace(/([?&]cookie=)[^&\s]+/g, '$1[redacted]')
    .replace(/(MUSIC_U=)[^;&\s]+/g, '$1[redacted]')
}

for (const method of ['log', 'info', 'warn', 'error']) {
  const original = console[method].bind(console)
  console[method] = (...args) => original(...args.map(redactSensitiveLog))
}

try {
  require('@neteasecloudmusicapienhanced/api/app.js')
} catch (err) {
  console.error('[echofield] 无法启动网易云 API：', err)
  console.error('[echofield] 请先执行 pnpm install，确认依赖已安装。')
  process.exit(1)
}
