import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function proxyApi(req, res, apiTarget, sessionId) {
  const incoming = new URL(req.url || '/', 'http://127.0.0.1')
  const target = new URL(incoming.pathname.replace(/^\/api/, '') || '/', apiTarget)
  target.search = incoming.search
  const headers = {
    accept: req.headers.accept || 'application/json',
    'content-type': req.headers['content-type'] || 'application/json',
    'user-agent': req.headers['user-agent'] || 'Echofield desktop',
  }
  if (req.headers.cookie) headers.cookie = req.headers.cookie
  if (sessionId) headers['x-echofield-session-id'] = sessionId

  const body =
    req.method && !['GET', 'HEAD'].includes(req.method)
      ? await new Promise((resolve, reject) => {
          const chunks = []
          req.on('data', (chunk) => chunks.push(chunk))
          req.on('end', () => resolve(Buffer.concat(chunks)))
          req.on('error', reject)
        })
      : undefined

  try {
    const response = await fetch(target, {
      method: req.method,
      headers,
      body,
    })
    const responseBody = Buffer.from(await response.arrayBuffer())
    const responseHeaders = {}
    response.headers.forEach((value, key) => {
      if (!['connection', 'transfer-encoding', 'content-length'].includes(key)) {
        responseHeaders[key] = value
      }
    })
    const setCookie = response.headers.getSetCookie?.()
    if (setCookie?.length) responseHeaders['set-cookie'] = setCookie
    responseHeaders['content-length'] = responseBody.length
    res.writeHead(response.status, responseHeaders)
    res.end(responseBody)
  } catch (error) {
    sendJson(res, 502, {
      code: 502,
      message: error instanceof Error ? error.message : '本地网易云接口请求失败',
    })
  }
}

function serveStatic(req, res, distDir) {
  const requestUrl = new URL(req.url || '/', 'http://127.0.0.1')
  const decodedPath = decodeURIComponent(requestUrl.pathname)
  const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '')
  const candidate = path.resolve(distDir, relative)
  const safeRoot = path.resolve(distDir)
  let filePath =
    candidate.startsWith(`${safeRoot}${path.sep}`) || candidate === safeRoot ? candidate : safeRoot

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(safeRoot, 'index.html')
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404)
    res.end('Not found')
    return
  }

  const extension = path.extname(filePath).toLowerCase()
  res.writeHead(200, {
    'content-type': MIME_TYPES[extension] || 'application/octet-stream',
    'cache-control': extension === '.html' ? 'no-cache' : 'public, max-age=3600',
  })
  fs.createReadStream(filePath).pipe(res)
}

export function startDesktopServer({
  distDir,
  apiTarget,
  sessionId = '',
  port = 0,
  host = '127.0.0.1',
}) {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/')) {
      void proxyApi(req, res, apiTarget, sessionId)
      return
    }
    serveStatic(req, res, distDir)
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const address = server.address()
      const actualPort = typeof address === 'object' && address ? address.port : port
      resolve({
        url: `http://${host}:${actualPort}`,
        port: actualPort,
        close: () => new Promise((done) => server.close(() => done())),
      })
    })
  })
}
