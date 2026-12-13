const port = process.env.CDP_PORT || '9333'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const target = targets.find((item) => item.type === 'page')
if (!target) throw new Error('No page target found')

const socket = new WebSocket(target.webSocketDebuggerUrl)
const pending = new Map()
let sequence = 0

socket.onmessage = (event) => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message)
    pending.delete(message.id)
  }
}

function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++sequence
    pending.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

function metricMap(result) {
  return Object.fromEntries(result.metrics.map((metric) => [metric.name, metric.value]))
}

await new Promise((resolve) => (socket.onopen = resolve))
await send('Performance.enable')
await send('Runtime.evaluate', {
  expression: `Array.from(document.querySelectorAll('nav button')).find((button) => button.textContent.includes('AI'))?.click()`,
  userGesture: true,
})
await sleep(2500)
const before = metricMap((await send('Performance.getMetrics')).result)
await sleep(5000)
const after = metricMap((await send('Performance.getMetrics')).result)

console.log(
  JSON.stringify(
    {
      taskSeconds: Number((after.TaskDuration - before.TaskDuration).toFixed(3)),
      scriptSeconds: Number((after.ScriptDuration - before.ScriptDuration).toFixed(3)),
      layoutSeconds: Number((after.LayoutDuration - before.LayoutDuration).toFixed(3)),
      styleSeconds: Number((after.RecalcStyleDuration - before.RecalcStyleDuration).toFixed(3)),
    },
    null,
    2,
  ),
)
socket.close()
