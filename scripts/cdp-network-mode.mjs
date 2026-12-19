const port = Number(process.argv[2] || 9333)
const mode = process.argv[3] || 'offline'
const offline = mode !== 'online'
const blockApi = mode === 'block-api'

const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
const target = targets.find((item) => item.type === 'page' && item.url?.includes('127.0.0.1'))
if (!target?.webSocketDebuggerUrl) throw new Error('没有找到 Echofield 调试页面')

const socket = new WebSocket(target.webSocketDebuggerUrl)
const pending = new Map()
let nextId = 1

function send(method, params = {}) {
  const id = nextId++
  socket.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (!message.id || !pending.has(message.id)) return
  const { resolve, reject } = pending.get(message.id)
  pending.delete(message.id)
  if (message.error) reject(new Error(message.error.message))
  else resolve(message.result)
})

await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', () => reject(new Error('无法连接 Electron 调试端口')), { once: true })
})

await send('Network.enable')
if (blockApi) {
  await send('Network.setBlockedURLs', { urls: [] })
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.method !== 'Fetch.requestPaused') return
    void send('Fetch.failRequest', {
      requestId: message.params.requestId,
      errorReason: 'ConnectionRefused',
    })
  })
  await send('Fetch.enable', {
    patterns: [{ urlPattern: '*api*', requestStage: 'Request' }],
  })
  await send('Page.reload', { ignoreCache: true })
  console.log('Echofield renderer network: /api requests are being failed')
  await new Promise((resolve) => setTimeout(resolve, 180_000))
} else {
  await send('Network.setBlockedURLs', { urls: [] })
  await send('Network.emulateNetworkConditions', {
    offline,
    latency: offline ? 250 : 0,
    downloadThroughput: offline ? 0 : -1,
    uploadThroughput: offline ? 0 : -1,
    connectionType: offline ? 'none' : 'wifi',
  })
  console.log(`Echofield renderer network: ${offline ? 'offline' : 'online'}`)
}
socket.close()
