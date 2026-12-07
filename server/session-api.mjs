import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT || 3001)
const HOST = process.env.HOST || '127.0.0.1'
const INTERNAL_API = process.env.INTERNAL_API || 'http://127.0.0.1:3002'
const SESSION_STORE_PATH = process.env.SESSION_STORE_PATH || ''
const SESSION_LOG_PATH = process.env.SESSION_LOG_PATH || ''
const PUBLIC_IP = process.env.ECHOFIELD_PUBLIC_IP || ''
const SESSION_COOKIE = 'echofield_session'
const SESSION_HEADER = 'x-echofield-session-id'
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60
const sessions = new Map()

function loadSessions() {
  if (!SESSION_STORE_PATH || !fs.existsSync(SESSION_STORE_PATH)) return
  try {
    const stored = JSON.parse(fs.readFileSync(SESSION_STORE_PATH, 'utf8'))
    for (const [id, session] of Object.entries(stored)) {
      if (session?.neteaseCookie) {
        sessions.set(id, {
          neteaseCookie: String(session.neteaseCookie),
          updatedAt: Number(session.updatedAt) || Date.now(),
        })
      }
    }
  } catch (error) {
    console.warn('[echofield] session store load failed:', error)
  }
}

function persistSessions() {
  if (!SESSION_STORE_PATH) return
  try {
    fs.mkdirSync(path.dirname(SESSION_STORE_PATH), { recursive: true })
    fs.writeFileSync(
      SESSION_STORE_PATH,
      JSON.stringify(Object.fromEntries(sessions), null, 2),
      'utf8',
    )
  } catch (error) {
    console.warn('[echofield] session store save failed:', error)
  }
}

function appendAuthLog(message) {
  if (!SESSION_LOG_PATH) return
  try {
    fs.mkdirSync(path.dirname(SESSION_LOG_PATH), { recursive: true })
    fs.appendFileSync(
      SESSION_LOG_PATH,
      `${new Date().toISOString()} ${message}\n`,
      'utf8',
    )
  } catch {
    // Diagnostics must never block login.
  }
}

function normalizeCookie(input) {
  const raw = Array.isArray(input) ? input.join('; ') : String(input || '')
  const ignored = new Set([
    'path',
    'domain',
    'expires',
    'max-age',
    'samesite',
    'secure',
    'httponly',
  ])
  const cookies = new Map()
  for (const part of raw.split(';')) {
    const value = part.trim()
    const separator = value.indexOf('=')
    if (separator <= 0) continue
    const name = value.slice(0, separator).trim()
    if (!name || ignored.has(name.toLowerCase())) continue
    cookies.set(name, `${name}=${value.slice(separator + 1).trim()}`)
  }
  return [...cookies.values()].join('; ')
}

loadSessions()

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=')
        return separator < 0
          ? [part, '']
          : [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))]
      }),
  )
}

function sessionCookie(sessionId, secure) {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
}

function copyResponseHeaders(headers) {
  const output = {}
  for (const [key, value] of Object.entries(headers)) {
    if (['connection', 'content-length', 'date', 'set-cookie', 'transfer-encoding'].includes(key)) continue
    if (value !== undefined) output[key] = value
  }
  return output
}

const server = http.createServer((req, res) => {
  const browserCookies = parseCookies(req.headers.cookie)
  const explicitSessionId = String(req.headers[SESSION_HEADER] || '').slice(0, 128)
  let sessionId = explicitSessionId || browserCookies[SESSION_COOKIE]
  let isNewSession = false
  if (!sessionId || !sessions.has(sessionId)) {
    if (!sessionId) sessionId = randomUUID()
    isNewSession = true
    sessions.set(sessionId, {
      neteaseCookie: '',
      updatedAt: Date.now(),
    })
  }

  const session = sessions.get(sessionId)
  session.updatedAt = Date.now()
  const pathname = new URL(req.url || '/', INTERNAL_API).pathname
  const target = new URL(req.url || '/', INTERNAL_API)
  if (session.neteaseCookie) target.searchParams.set('cookie', session.neteaseCookie)
  if (PUBLIC_IP) {
    target.searchParams.set('realIP', PUBLIC_IP)
    target.searchParams.set('randomCNIP', 'false')
  }
  if (process.env.ECHOFIELD_DEBUG_SESSION) {
    console.log(
      `[echofield] session request id=${sessionId} requested=${explicitSessionId || '-'} explicit=${Boolean(explicitSessionId)} size=${sessions.size} path=${pathname} hasCookie=${Boolean(session.neteaseCookie)}`,
    )
  }

  const proxyReq = http.request(
    target,
    {
      method: req.method,
      headers: {
        accept: req.headers.accept || 'application/json',
        'content-type': req.headers['content-type'] || 'application/json',
        'user-agent': req.headers['user-agent'] || 'Echofield public gateway',
      },
    },
    (proxyRes) => {
      const chunks = []
      const upstreamSetCookies = proxyRes.headers['set-cookie'] || []
      proxyRes.on('data', (chunk) => chunks.push(chunk))
      proxyRes.on('end', () => {
        let body = Buffer.concat(chunks)

        if (pathname === '/login/qr/check') {
          try {
            const parsed = JSON.parse(body.toString('utf8'))
            const code = Number(parsed?.code ?? parsed?.data?.code)
            const message = String(parsed?.message ?? parsed?.data?.message ?? '').slice(0, 80)
            appendAuthLog(
              `qr_check code=${code || 'unknown'} message=${message || '-'} session=${sessionId.slice(0, 8)} realIP=${Boolean(PUBLIC_IP)} hasBodyCookie=${Boolean(parsed?.cookie || parsed?.data?.cookie)} hasSetCookie=${upstreamSetCookies.length > 0}`,
            )
            if (code === 803) {
              const cookie = normalizeCookie([
                parsed?.cookie,
                parsed?.data?.cookie,
                ...upstreamSetCookies,
              ])
              if (!cookie) {
                appendAuthLog(`qr_success_without_cookie session=${sessionId.slice(0, 8)}`)
              } else {
                session.neteaseCookie = cookie
                appendAuthLog(
                  `qr_cookie_saved session=${sessionId.slice(0, 8)} length=${cookie.length}`,
                )
                persistSessions()
                if (process.env.ECHOFIELD_DEBUG_SESSION) {
                  console.log(
                    `[echofield] session captured QR cookie id=${sessionId} length=${cookie.length}`,
                  )
                }
                parsed.cookie = undefined
                if (parsed.data && typeof parsed.data === 'object') {
                  parsed.data.cookie = undefined
                }
                body = Buffer.from(JSON.stringify(parsed))
              }
            }
          } catch {
            // Keep the upstream response intact when it is not JSON.
          }
        }

        if (pathname === '/logout') {
          session.neteaseCookie = ''
          appendAuthLog(`logout session=${sessionId.slice(0, 8)}`)
          persistSessions()
        }

        const headers = copyResponseHeaders(proxyRes.headers)
        headers['content-length'] = body.length
        const secure =
          req.headers['x-forwarded-proto'] === 'https' ||
          String(req.headers.host || '').includes('.trycloudflare.com')
        if (isNewSession || secure) {
          headers['set-cookie'] = sessionCookie(sessionId, secure)
        }
        res.writeHead(proxyRes.statusCode || 500, headers)
        res.end(body)
      })
    },
  )

  proxyReq.on('error', (error) => {
    console.error('[echofield] session API proxy failed:', error)
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json' })
    }
    res.end(JSON.stringify({ code: 502, message: '网易云接口暂时不可用' }))
  })
  req.pipe(proxyReq)
})

setInterval(() => {
  const expiresBefore = Date.now() - SESSION_MAX_AGE_SECONDS * 1000
  for (const [sessionId, session] of sessions) {
    if (session.updatedAt < expiresBefore) sessions.delete(sessionId)
  }
  persistSessions()
}, 60 * 60 * 1000).unref()

server.listen(PORT, HOST, () => {
  console.log(`[echofield] session API listening on http://${HOST}:${PORT}`)
  console.log(`[echofield] internal Netease API: ${INTERNAL_API}`)
})
