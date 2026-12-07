import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

function close(server) {
  return new Promise((resolve) => server.close(resolve))
}

async function waitForService(url) {
  for (let index = 0; index < 40; index++) {
    try {
      const response = await fetch(url)
      if (response.status < 500) return
    } catch {
      /* Keep waiting for the child process. */
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw new Error('session API did not start')
}

function startSessionApi(port, internalApi, storePath) {
  const child = spawn(process.execPath, ['server/session-api.mjs'], {
    cwd: path.resolve('.'),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      INTERNAL_API: internalApi,
      SESSION_STORE_PATH: storePath,
      ECHOFIELD_PUBLIC_IP: '58.19.30.37',
    },
    stdio: 'ignore',
  })
  return child
}

async function stopChild(child) {
  if (child.exitCode !== null) return
  child.kill()
  await new Promise((resolve) => child.once('exit', resolve))
}

const storePath = path.join(os.tmpdir(), `echofield-session-check-${randomUUID()}.json`)
const sessionId = randomUUID()
let sessionProcess
let internalServer
let forwardedCookie = ''
let forwardedRealIp = ''
let forwardedRandomCnIp = ''

try {
  internalServer = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    res.setHeader('content-type', 'application/json')
    if (url.pathname === '/login/qr/check') {
      forwardedRealIp = url.searchParams.get('realIP') || ''
      forwardedRandomCnIp = url.searchParams.get('randomCNIP') || ''
      res.setHeader('set-cookie', ['MUSIC_U=test-token; Path=/; HttpOnly'])
      res.end(JSON.stringify({ code: '803', message: '授权登陆成功' }))
      return
    }
    if (url.pathname === '/user/account') {
      forwardedCookie = url.searchParams.get('cookie') || ''
      const authenticated = forwardedCookie.includes('MUSIC_U=test-token')
      res.end(
        JSON.stringify(
          authenticated
            ? {
                code: 200,
                account: { id: 42, userName: 'session-test' },
                profile: { userId: 42, nickname: '登录测试用户', avatarUrl: '', vipType: 0 },
              }
            : { code: 200, account: null, profile: null },
        ),
      )
      return
    }
    res.end(JSON.stringify({ code: 200 }))
  })
  const internalPort = await listen(internalServer)
  const reserveServer = http.createServer()
  const sessionPort = await listen(reserveServer)
  await close(reserveServer)

  sessionProcess = startSessionApi(
    sessionPort,
    `http://127.0.0.1:${internalPort}`,
    storePath,
  )
  const sessionBase = `http://127.0.0.1:${sessionPort}`
  await waitForService(`${sessionBase}/user/account`)
  const headers = { 'x-echofield-session-id': sessionId }

  const qrResponse = await fetch(`${sessionBase}/login/qr/check?key=test`, { headers })
  const qrPayload = await qrResponse.json()
  assert.equal(Number(qrPayload.code), 803)
  assert.equal(qrPayload.cookie, undefined)
  assert.equal(forwardedRealIp, '58.19.30.37')
  assert.equal(forwardedRandomCnIp, 'false')

  const accountResponse = await fetch(`${sessionBase}/user/account`, { headers })
  const accountPayload = await accountResponse.json()
  assert.match(forwardedCookie, /MUSIC_U=test-token/)
  assert.equal(accountPayload.profile?.nickname, '登录测试用户')
  assert.ok(fs.existsSync(storePath))

  await stopChild(sessionProcess)
  sessionProcess = startSessionApi(
    sessionPort,
    `http://127.0.0.1:${internalPort}`,
    storePath,
  )
  await waitForService(`${sessionBase}/user/account`)
  const restoredResponse = await fetch(`${sessionBase}/user/account`, { headers })
  const restoredPayload = await restoredResponse.json()
  assert.equal(restoredPayload.profile?.nickname, '登录测试用户')
  console.log('Session API check passed: QR cookie capture and restart persistence verified')
} finally {
  if (sessionProcess) await stopChild(sessionProcess)
  if (internalServer) await close(internalServer)
  fs.rmSync(storePath, { force: true })
}
