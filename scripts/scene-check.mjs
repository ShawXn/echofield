// 用 CDP 驱动无头 Edge：打开页面、收集控制台错误、检查 WebGL 与画布、截图。
import { writeFileSync } from 'node:fs'

const PORT = process.env.CDP_PORT || '9333'
const URL_TO_OPEN = process.env.PAGE_URL || 'http://127.0.0.1:5173/'
const VIEWPORT_WIDTH = Number(process.env.VIEWPORT_WIDTH || 1440)
const VIEWPORT_HEIGHT = Number(process.env.VIEWPORT_HEIGHT || 900)
const VIEWPORT_MOBILE = process.env.VIEWPORT_MOBILE === 'true'
const SKIP_NAVIGATE = process.env.SKIP_NAVIGATE === 'true'
const SCREENSHOT_PATH = process.env.SCREENSHOT_PATH || 'refs/app-screenshot.png'
const POST_CLICK_WAIT_MS = Number(process.env.POST_CLICK_WAIT_MS || 1200)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function getPageTarget() {
  for (let i = 0; i < 30; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch {
      /* not up yet */
    }
    await sleep(300)
  }
  throw new Error('CDP endpoint not reachable')
}

const target = await getPageTarget()
const ws = new WebSocket(target.webSocketDebuggerUrl)
const pending = new Map()
const logs = []
let seq = 0

ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
    return
  }
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')
    logs.push(`${msg.params.type.toUpperCase()}: ${text}`)
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    logs.push(`EXCEPTION: ${d.exception?.description || d.text}`)
  }
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
    logs.push(`LOG: ${msg.params.entry.text} ${msg.params.entry.url || ''}`)
  }
}

function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++seq
    pending.set(id, resolve)
    ws.send(JSON.stringify({ id, method, params }))
  })
}

await new Promise((resolve) => (ws.onopen = resolve))
await send('Runtime.enable')
await send('Log.enable')
await send('Page.enable')
if (process.env.INIT_SCRIPT) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: process.env.INIT_SCRIPT })
}
await send('Emulation.setDeviceMetricsOverride', {
  width: VIEWPORT_WIDTH,
  height: VIEWPORT_HEIGHT,
  deviceScaleFactor: 1,
  mobile: VIEWPORT_MOBILE,
})
if (!SKIP_NAVIGATE) {
  await send('Page.navigate', { url: URL_TO_OPEN })
  await sleep(8000)
} else {
  await sleep(500)
}

if (process.env.CLICK_X && process.env.CLICK_Y) {
  const x = Number(process.env.CLICK_X)
  const y = Number(process.env.CLICK_Y)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await sleep(900)
}

if (process.env.DRAG_FROM_X && process.env.DRAG_FROM_Y && process.env.DRAG_TO_X && process.env.DRAG_TO_Y) {
  const fromX = Number(process.env.DRAG_FROM_X)
  const fromY = Number(process.env.DRAG_FROM_Y)
  const toX = Number(process.env.DRAG_TO_X)
  const toY = Number(process.env.DRAG_TO_Y)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fromX, y: fromY })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fromX, y: fromY, button: 'left', clickCount: 1 })
  for (let step = 1; step <= 8; step++) {
    const x = fromX + ((toX - fromX) * step) / 8
    const y = fromY + ((toY - fromY) * step) / 8
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 })
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: toY, button: 'left', clickCount: 1 })
  await sleep(1000)
}

if (process.env.INJECT) {
  const injected = await send('Runtime.evaluate', {
    expression: process.env.INJECT,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
  if (injected.result?.exceptionDetails) {
    logs.push('INJECT FAILED: ' + JSON.stringify(injected.result.exceptionDetails))
  } else {
    console.log('INJECT OK ->', JSON.stringify(injected.result?.result?.value))
  }
  await sleep(2500)
}

if (process.env.POST_CLICK_X && process.env.POST_CLICK_Y) {
  const x = Number(process.env.POST_CLICK_X)
  const y = Number(process.env.POST_CLICK_Y)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await sleep(POST_CLICK_WAIT_MS)
}

if (
  process.env.POST_DRAG_FROM_X &&
  process.env.POST_DRAG_FROM_Y &&
  process.env.POST_DRAG_TO_X &&
  process.env.POST_DRAG_TO_Y
) {
  const fromX = Number(process.env.POST_DRAG_FROM_X)
  const fromY = Number(process.env.POST_DRAG_FROM_Y)
  const toX = Number(process.env.POST_DRAG_TO_X)
  const toY = Number(process.env.POST_DRAG_TO_Y)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fromX, y: fromY })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fromX, y: fromY, button: 'left', clickCount: 1 })
  for (let step = 1; step <= 10; step++) {
    const x = fromX + ((toX - fromX) * step) / 10
    const y = fromY + ((toY - fromY) * step) / 10
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 })
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: toY, button: 'left', clickCount: 1 })
  await sleep(1200)
}

const probe = await send('Runtime.evaluate', {
  returnByValue: true,
  expression: `(() => {
    const c = document.querySelector('canvas');
    const test = document.createElement('canvas');
    const gl = test.getContext('webgl2') || test.getContext('webgl');
    return {
      canvas: c ? { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight } : null,
      webgl: !!gl,
      renderer: gl ? (gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) || 'unknown') : null,
      title: document.title,
      bodyText: document.body.innerText.slice(0, 240).replace(/\\n+/g, ' | '),
      hasSearch: !!document.querySelector('.search input'),
      hasPlayer: !!document.querySelector('.player'),
    };
  })()`,
})

console.log('PROBE:', JSON.stringify(probe.result?.result?.value, null, 2))
console.log('LOGS:', logs.length ? '\n  ' + logs.join('\n  ') : '(none)')

const shot = await send('Page.captureScreenshot', { format: 'png' })
if (shot.result?.data) {
  writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.result.data, 'base64'))
  console.log(`SCREENSHOT: ${SCREENSHOT_PATH}`)
}
ws.close()
