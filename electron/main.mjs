import { app, BrowserWindow, dialog, ipcMain, Notification, safeStorage, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { EchofieldDatabase } from './database.mjs'
import { LocalAiCurator } from './ai-curator.mjs'
import { DeepSeekCurator } from './deepseek-curator.mjs'
import { startDesktopServer } from '../server/desktop-server.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.join(__dirname, '..')
const DEEPSEEK_KEY_SETTING = 'deepseek_api_key'
const DEEPSEEK_MODEL_SETTING = 'deepseek_model'
const AI_PROVIDER_SETTING = 'ai_provider'

function ignoreBrokenPipe(error) {
  if (error?.code !== 'EPIPE') throw error
}

process.stdout.on('error', ignoreBrokenPipe)
process.stderr.on('error', ignoreBrokenPipe)

let mainWindow = null
let desktopServer = null
let database = null
let aiCurator = null

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitForService(url, timeoutMs = 20_000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      /* Service is still starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  throw new Error(`服务启动超时：${url}`)
}

async function detectPublicIp() {
  const providers = [
    {
      url: 'https://myip.ipip.net/json',
      read: (data) => data?.data?.ip,
    },
    {
      url: 'https://api.ipify.org?format=json',
      read: (data) => data?.ip,
    },
  ]
  for (const provider of providers) {
    try {
      const response = await fetch(provider.url, {
        signal: AbortSignal.timeout(7000),
        headers: { 'user-agent': 'Echofield desktop' },
      })
      if (!response.ok) continue
      const value = String(provider.read(await response.json()) || '').trim()
      if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) return value
    } catch {
      // Try the next provider.
    }
  }
  return ''
}

function requireDatabase() {
  if (!database) throw new Error('本地数据库尚未初始化')
  return database
}

function getDesktopSessionId() {
  const sessionIdPath = path.join(app.getPath('userData'), 'desktop-session-id.txt')
  if (fs.existsSync(sessionIdPath)) {
    const stored = fs.readFileSync(sessionIdPath, 'utf8').trim()
    if (stored) return stored
  }
  const sessionId = randomUUID()
  fs.mkdirSync(path.dirname(sessionIdPath), { recursive: true })
  fs.writeFileSync(sessionIdPath, sessionId, 'utf8')
  return sessionId
}

function encryptSecret(value) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统无法使用安全凭据存储')
  }
  return `safe:${safeStorage.encryptString(value).toString('base64')}`
}

function decryptSecret(value) {
  if (!value) return ''
  if (!value.startsWith('safe:')) return ''
  if (!safeStorage.isEncryptionAvailable()) return ''
  try {
    return safeStorage.decryptString(Buffer.from(value.slice(5), 'base64'))
  } catch {
    return ''
  }
}

function getDeepSeekKey() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY
  return decryptSecret(requireDatabase().getSetting(DEEPSEEK_KEY_SETTING))
}

function getDeepSeekConfig() {
  const key = getDeepSeekKey()
  const model = requireDatabase().getSetting(DEEPSEEK_MODEL_SETTING) || 'deepseek-chat'
  return {
    configured: Boolean(key),
    provider: key ? 'deepseek' : 'local',
    model: ['deepseek-chat', 'deepseek-reasoner'].includes(model)
      ? model
      : 'deepseek-chat',
    keyHint: key ? `••••${key.slice(-4)}` : '',
    source: process.env.DEEPSEEK_API_KEY ? 'environment' : key ? 'secure-storage' : 'none',
  }
}

async function verifyDeepSeekKey(key) {
  let response
  try {
    response = await fetch('https://api.deepseek.com/models', {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new Error('无法连接 DeepSeek，请检查网络后重试')
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error('DeepSeek API Key 无效或已失效，请在平台重新创建后再填写')
  }
  if (!response.ok) {
    throw new Error(`DeepSeek Key 验证失败（HTTP ${response.status}）`)
  }
}

function registerIpc() {
  ipcMain.handle('native:get-info', () => ({
    isDesktop: true,
    version: app.getVersion(),
    platform: process.platform,
    databasePath: database?.filePath ?? '',
  }))

  ipcMain.handle('db:list-playlists', () => requireDatabase().listPlaylists())
  ipcMain.handle('db:get-playlist', (_event, id) => requireDatabase().getPlaylist(String(id)))
  ipcMain.handle('db:update-playlist', (_event, { id, payload }) =>
    requireDatabase().updatePlaylist(String(id), payload),
  )
  ipcMain.handle('db:delete-playlist', (_event, id) =>
    requireDatabase().deletePlaylist(String(id)),
  )
  ipcMain.handle('db:save-curation', (_event, payload) => {
    const id = String(payload?.id || randomUUID())
    const items = Array.isArray(payload?.items) ? payload.items : []
    return requireDatabase().saveCuration({
      id,
      name: String(payload?.name || 'AI 场景歌单'),
      query: String(payload?.query || ''),
      scene: String(payload?.scene || ''),
      model: String(payload?.model || 'local-naive-bayes-v1'),
      confidence: Number(payload?.confidence || 0),
      items,
    })
  })
  ipcMain.handle('db:record-curation-feedback', (_event, { id, feedback }) =>
    requireDatabase().recordCurationFeedback(String(id), String(feedback)),
  )
  ipcMain.handle('db:set-favorite', (_event, { track, favorite }) =>
    requireDatabase().setFavorite(track, Boolean(favorite)),
  )
  ipcMain.handle('db:list-favorites', () => requireDatabase().listFavorites())
  ipcMain.handle('db:cache-tracks', (_event, tracks) =>
    requireDatabase().cacheTracks(Array.isArray(tracks) ? tracks : []),
  )
  ipcMain.handle('db:list-cached-tracks', (_event, limit) =>
    requireDatabase().listCachedTracks(Number(limit) || 60),
  )
  ipcMain.handle('db:record-listening', (_event, session) =>
    requireDatabase().recordListening(session),
  )
  ipcMain.handle('db:get-stats', () => requireDatabase().getStats())
  ipcMain.handle('db:get-setting', (_event, key) =>
    requireDatabase().getSetting(String(key)),
  )
  ipcMain.handle('db:set-setting', (_event, { key, value }) =>
    requireDatabase().setSetting(String(key), String(value)),
  )

  ipcMain.handle('ai:get-config', () => getDeepSeekConfig())
  ipcMain.handle('ai:set-deepseek', async (_event, payload) => {
    const key = String(payload?.key || '').trim()
    const model = String(payload?.model || 'deepseek-chat')
    if (!['deepseek-chat', 'deepseek-reasoner'].includes(model)) {
      throw new Error('不支持的 DeepSeek 模型')
    }
    if (key) await verifyDeepSeekKey(key)
    if (key) requireDatabase().setSetting(DEEPSEEK_KEY_SETTING, encryptSecret(key))
    if (!getDeepSeekKey()) throw new Error('请输入 DeepSeek API Key')
    requireDatabase().setSetting(DEEPSEEK_MODEL_SETTING, model)
    requireDatabase().setSetting(AI_PROVIDER_SETTING, 'deepseek')
    return getDeepSeekConfig()
  })
  ipcMain.handle('ai:clear-deepseek', () => {
    requireDatabase().setSetting(DEEPSEEK_KEY_SETTING, '')
    requireDatabase().setSetting(AI_PROVIDER_SETTING, 'local')
    return getDeepSeekConfig()
  })

  ipcMain.handle('ai:curate', async (_event, payload) => {
    if (!aiCurator) throw new Error('AI 策展器尚未初始化')
    const stats = requireDatabase().getStats()
    const query = String(payload?.query || '')
    const candidates = Array.isArray(payload?.candidates) ? payload.candidates : []
    const historyIds = (stats.topTracks ?? []).map((track) => track.id)
    const key = getDeepSeekKey()
    if (key) {
      try {
        const config = getDeepSeekConfig()
        const curator = new DeepSeekCurator({
          apiKey: key,
          model: config.model,
        })
        return await curator.curate({ query, candidates, historyIds })
      } catch (error) {
        const local = aiCurator.curate({
          query,
          candidates,
          historyIds,
          rejectedScenes: stats.rejectedScenes ?? [],
        })
        return {
          ...local,
          provider: 'local-fallback',
          title: `${local.sceneLabel}场景歌单`,
          warning: `DeepSeek 调用失败，已使用本地模型：${error instanceof Error ? error.message : '未知错误'}`,
        }
      }
    }
    const local = aiCurator.curate({
      query,
      candidates,
      historyIds,
      rejectedScenes: stats.rejectedScenes ?? [],
    })
    return {
      ...local,
      provider: 'local',
      title: `${local.sceneLabel}场景歌单`,
    }
  })

  ipcMain.handle('native:notify', (_event, { title, body }) => {
    if (!Notification.isSupported()) return false
    new Notification({
      title: String(title || 'Echofield'),
      body: String(body || ''),
    }).show()
    return true
  })

  ipcMain.handle('native:export-playlist', async (_event, playlist) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 AI 场景歌单',
      defaultPath: `${String(playlist?.name || 'echofield-playlist').replace(/[\\/:*?"<>|]/g, '-')}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (result.canceled || !result.filePath) return null
    fs.writeFileSync(result.filePath, JSON.stringify(playlist, null, 2), 'utf8')
    return result.filePath
  })

  ipcMain.handle('native:open-data-folder', async () => {
    await shell.openPath(app.getPath('userData'))
    return true
  })

  ipcMain.handle('native:export-database', async () => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出本地数据库',
      defaultPath: 'echofield.sqlite',
      filters: [{ name: 'SQLite', extensions: ['sqlite', 'db'] }],
    })
    if (result.canceled || !result.filePath) return null
    requireDatabase().exportToFile(result.filePath)
    return result.filePath
  })
}

async function boot() {
  const apiPort = await getFreePort()
  const sessionPort = await getFreePort()
  const sessionStorePath = path.join(app.getPath('userData'), 'netease-sessions.json')
  const publicIp = await detectPublicIp()
  process.env.ENABLE_RANDOM_CN_IP = 'false'
  process.env.ECHOFIELD_PUBLIC_IP = publicIp

  process.env.PORT = String(apiPort)
  process.env.HOST = '127.0.0.1'
  await import(pathToFileURL(path.join(appRoot, 'server', 'api.mjs')).href)
  await waitForService(`http://127.0.0.1:${apiPort}/user/account`)

  process.env.PORT = String(sessionPort)
  process.env.HOST = '127.0.0.1'
  process.env.INTERNAL_API = `http://127.0.0.1:${apiPort}`
  process.env.SESSION_STORE_PATH = sessionStorePath
  process.env.SESSION_LOG_PATH = path.join(app.getPath('userData'), 'auth-debug.log')
  await import(pathToFileURL(path.join(appRoot, 'server', 'session-api.mjs')).href)
  await waitForService(`http://127.0.0.1:${sessionPort}/user/account`)

  const databasePath = path.join(app.getPath('userData'), 'echofield.sqlite')
  database = await EchofieldDatabase.open(databasePath)
  aiCurator = new LocalAiCurator()
  registerIpc()

  desktopServer = await startDesktopServer({
    distDir: path.join(appRoot, 'dist'),
    apiTarget: `http://127.0.0.1:${sessionPort}`,
    sessionId: getDesktopSessionId(),
  })

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#07090c',
    title: 'Echofield',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })
  await mainWindow.loadURL(desktopServer.url)
  mainWindow.once('ready-to-show', () => mainWindow?.show())
}

const hasLock = app.requestSingleInstanceLock()
if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(boot).catch((error) => {
    console.error('[echofield] desktop boot failed:', error)
    dialog.showErrorBox('Echofield 启动失败', String(error?.message || error))
    app.quit()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    database?.close()
    database = null
    void desktopServer?.close()
    desktopServer = null
  })
}
