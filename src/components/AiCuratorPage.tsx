import { useCallback, useEffect, useState } from 'react'
import {
  getDailyRecommendations,
  getLyric,
  getPersonalizedNewSongs,
  searchTracks,
  secureUrl,
  type Track,
} from '../api/ncm'
import { parseLrc, parseYrc } from '../lyrics/lrc'
import { Icon } from './Icon'

type AiCuratorPageProps = {
  featuredTracks: Track[]
  onPlay: (track: Track, queue: Track[]) => void
}

type NativeStats = {
  unique_tracks: number
  sessions: number
  seconds: number
  topTracks: Array<NativeTrack & { plays: number; seconds: number }>
  feedback: {
    helpful: number
    not_for_me: number
  }
}

type AiConfig = {
  configured: boolean
  provider: 'deepseek' | 'local'
  model: 'deepseek-chat' | 'deepseek-reasoner'
  keyHint: string
  source: 'environment' | 'secure-storage' | 'none'
}

const PROMPT_PRESETS = [
  '早上坐地铁，想听轻快但不太吵的歌',
  '写代码时循环，不要打断思路',
  '睡前放松，慢一点、温柔一点',
  '运动会，燃一点、节奏强，但不要土味喊麦',
  '下雨天一个人在家，想听华语慢歌',
]

function uniqueTracks(tracks: Track[]) {
  const seen = new Set<number>()
  return tracks.filter((track) => {
    if (!track.id || seen.has(track.id)) return false
    seen.add(track.id)
    return true
  })
}

function lyricExcerpt(raw: { lrc: string; yrc: string }) {
  const lines = raw.yrc ? parseYrc(raw.yrc) : parseLrc(raw.lrc)
  return lines
    .map((line) => line.text)
    .join(' ')
    .slice(0, 900)
}

function nativeItemToTrack(item: NativePlaylistItem): Track {
  return {
    id: item.id,
    name: item.name,
    artists: item.artists,
    album: item.album,
    albumId: 0,
    cover: item.cover,
    duration: item.duration,
  }
}

function cachedTrackToTrack(item: NativeTrack): Track {
  return {
    id: item.id,
    name: item.name,
    artists: item.artists,
    album: item.album,
    albumId: item.albumId ?? 0,
    cover: item.cover,
    duration: item.duration,
  }
}

export function AiCuratorPage({ featuredTracks, onPlay }: AiCuratorPageProps) {
  const native = window.echofieldNative
  const [prompt, setPrompt] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [playlist, setPlaylist] = useState<NativePlaylist | null>(null)
  const [savedPlaylists, setSavedPlaylists] = useState<NativePlaylist[]>([])
  const [stats, setStats] = useState<NativeStats | null>(null)
  const [source, setSource] = useState<'online' | 'cache' | null>(null)
  const [savingFeedback, setSavingFeedback] = useState(false)
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState<'deepseek-chat' | 'deepseek-reasoner'>('deepseek-chat')
  const [savingConfig, setSavingConfig] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [provider, setProvider] = useState<'deepseek' | 'local' | 'local-fallback' | null>(null)
  const [resultSummary, setResultSummary] = useState('')
  const [warning, setWarning] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftItems, setDraftItems] = useState<NativePlaylistItem[]>([])
  const [savingEditor, setSavingEditor] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)

  const refreshLocalData = useCallback(async () => {
    if (!native) return
    const [nextPlaylists, nextStats] = await Promise.all([
      native.database.listPlaylists(),
      native.database.getStats(),
    ])
    setSavedPlaylists(nextPlaylists)
    setStats(nextStats)
  }, [native])

  useEffect(() => {
    void refreshLocalData()
  }, [refreshLocalData])

  useEffect(() => {
    if (!native) return
    void native.ai.getConfig().then((config) => {
      setAiConfig(config)
      setModel(config.model)
    })
  }, [native])

  const openSettings = () => {
    setApiKey('')
    setSettingsError(null)
    setModel(aiConfig?.model ?? 'deepseek-chat')
    setSettingsOpen(true)
  }

  const saveDeepSeekConfig = async () => {
    if (!native) return
    if (!apiKey.trim() && !aiConfig?.configured) {
      setSettingsError('请输入 DeepSeek API Key')
      return
    }
    setSavingConfig(true)
    setSettingsError(null)
    try {
      const config = await native.ai.setDeepSeek({ key: apiKey.trim(), model })
      setAiConfig(config)
      setSettingsOpen(false)
      setApiKey('')
    } catch (nextError) {
      setSettingsError(nextError instanceof Error ? nextError.message : 'DeepSeek 配置保存失败')
    } finally {
      setSavingConfig(false)
    }
  }

  const clearDeepSeekConfig = async () => {
    if (!native) return
    setSavingConfig(true)
    setSettingsError(null)
    try {
      const config = await native.ai.clearDeepSeek()
      setAiConfig(config)
      setModel(config.model)
    } catch (nextError) {
      setSettingsError(nextError instanceof Error ? nextError.message : 'DeepSeek 配置清除失败')
    } finally {
      setSavingConfig(false)
    }
  }

  const generate = async () => {
    const query = prompt.trim()
    if (!native) {
      setError('AI 本地策展仅在桌面安装版中可用。')
      return
    }
    if (query.length < 4) {
      setError('请用一句完整的话描述当前场景。')
      return
    }

    setGenerating(true)
    setError(null)
    setWarning(null)
    setNotice(null)
    setEditorOpen(false)
    setProvider(null)
    setResultSummary('')
    setPlaylist(null)
    try {
      const [searchResult, fresh, daily] = await Promise.all([
        searchTracks(query, 24).catch(() => []),
        getPersonalizedNewSongs(30).catch(() => []),
        getDailyRecommendations().catch(() => []),
      ])
      const onlineCandidates = uniqueTracks([
        ...searchResult,
        ...featuredTracks,
        ...fresh,
        ...daily,
      ]).slice(0, 32)
      let candidates = onlineCandidates
      let candidateSource: 'online' | 'cache' = 'online'
      if (onlineCandidates.length < 4) {
        const cached = await native.database.listCachedTracks(60)
        candidates = uniqueTracks([
          ...onlineCandidates,
          ...cached.map(cachedTrackToTrack),
        ]).slice(0, 48)
        candidateSource = 'cache'
      } else {
        await native.database.cacheTracks(onlineCandidates).catch(() => 0)
      }
      if (candidates.length < 4) {
        throw new Error('网易云接口暂时不可用，本地也还没有足够缓存。联网成功生成一次后可离线复用。')
      }

      const lyricCandidates = await Promise.all(
        candidates.slice(0, 24).map(async (track) => {
          if (candidateSource === 'cache') {
            return { track, lyricExcerpt: '', context: query }
          }
          try {
            const lyric = await getLyric(track.id)
            return {
              track,
              lyricExcerpt: lyricExcerpt(lyric),
              context: query,
            }
          } catch {
            return { track, lyricExcerpt: '', context: query }
          }
        }),
      )
      const result = await native.ai.curate({
        query,
        candidates: lyricCandidates,
      })
      const saved = await native.database.saveCuration({
        name: result.title || `AI · ${result.sceneLabel} · ${new Date().toLocaleDateString('zh-CN')}`,
        query,
        scene: result.scene,
        model: result.model,
        confidence: result.confidence,
        items: result.items,
      })
      setPlaylist(saved)
      setSource(candidateSource)
      setProvider(result.provider)
      setResultSummary(result.summary || '')
      setWarning(result.warning || null)
      await refreshLocalData()
      void native.notify(
        result.provider === 'deepseek' ? 'DeepSeek 歌单已生成' : 'AI 场景歌单已生成',
        `${result.title || result.sceneLabel} · ${saved.items?.length ?? 0} 首`,
      )
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'AI 策展失败')
    } finally {
      setGenerating(false)
    }
  }

  const recordFeedback = async (feedback: 'helpful' | 'not_for_me') => {
    if (!native || !playlist) return
    setSavingFeedback(true)
    setNotice(null)
    try {
      const updated = await native.database.recordCurationFeedback(playlist.id, feedback)
      setPlaylist(updated)
      await refreshLocalData()
      setNotice(
        feedback === 'helpful'
          ? '已记录为“合适”。'
          : '已记录为“不合适”，本地策展将参考这条反馈。',
      )
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '反馈保存失败')
    } finally {
      setSavingFeedback(false)
    }
  }

  const playPlaylist = async (id: string) => {
    if (!native) return
    const full = await native.database.getPlaylist(id)
    if (!full?.items?.length) {
      setError('本地歌单已不存在或没有可播放曲目。')
      return
    }
    setNotice(null)
    setPlaylist(full)
    const queue = full.items.map(nativeItemToTrack)
    onPlay(queue[0], queue)
  }

  const openPlaylist = async (id: string) => {
    if (!native) return
    setError(null)
    setNotice(null)
    try {
      const full = await native.database.getPlaylist(id)
      if (!full?.items?.length) {
        setError('本地歌单已不存在或没有可播放曲目。')
        return
      }
      setPlaylist(full)
      setSource(null)
      setProvider(null)
      setResultSummary('')
      setWarning(null)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '本地歌单读取失败')
    }
  }

  const openEditor = () => {
    if (!playlist?.items?.length) return
    setDraftName(playlist.name)
    setDraftItems(playlist.items.map((item) => ({ ...item })))
    setEditorError(null)
    setNotice(null)
    setEditorOpen(true)
  }

  const changeDraftReason = (id: number, reason: string) => {
    setDraftItems((items) => items.map((item) => (item.id === id ? { ...item, reason } : item)))
  }

  const moveDraftItem = (index: number, offset: -1 | 1) => {
    const target = index + offset
    if (target < 0 || target >= draftItems.length) return
    setDraftItems((items) => {
      const next = [...items]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const removeDraftItem = (id: number) => {
    setDraftItems((items) => items.filter((item) => item.id !== id))
  }

  const savePlaylistEdits = async () => {
    if (!native || !playlist) return
    const name = draftName.trim()
    if (name.length < 2) {
      setEditorError('歌单名称至少需要 2 个字符。')
      return
    }
    if (draftItems.length === 0) {
      setEditorError('歌单至少保留一首歌曲。')
      return
    }
    setSavingEditor(true)
    setEditorError(null)
    try {
      const updated = await native.database.updatePlaylist(playlist.id, {
        name,
        items: draftItems.map((item) => ({ trackId: item.id, reason: item.reason.trim() })),
      })
      setPlaylist(updated)
      setEditorOpen(false)
      setNotice('歌单修改已保存，原反馈已清除。')
      await refreshLocalData()
    } catch (nextError) {
      setEditorError(nextError instanceof Error ? nextError.message : '歌单保存失败')
    } finally {
      setSavingEditor(false)
    }
  }

  const removePlaylist = async (id: string) => {
    if (!native || !window.confirm('删除这份本地 AI 歌单？')) return
    setError(null)
    setNotice(null)
    try {
      await native.database.deletePlaylist(id)
      if (playlist?.id === id) setPlaylist(null)
      await refreshLocalData()
      setNotice('本地歌单已删除。')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '删除歌单失败')
    }
  }

  if (!native) {
    return (
      <section className="ai-curator-page">
        <div className="curator-desktop-only">
          <Icon name="compass" size={30} />
          <h1>AI 策展在桌面安装版中运行</h1>
          <p>桌面版会在本地保存歌单、收听历史和 AI 生成结果。</p>
        </div>
      </section>
    )
  }

  const queue = playlist?.items?.map(nativeItemToTrack) ?? []

  return (
    <section className="ai-curator-page">
      <header className="curator-header">
        <div>
          <span className="album-page-kicker">DEEPSEEK × LOCAL CURATION</span>
          <h1>AI 场景策展</h1>
          <p>理解活动、情绪、节奏和语言偏好，从真实候选歌曲中精准策展。</p>
          <div className="curator-model-row">
            <span className={aiConfig?.configured ? 'connected' : ''}>
              <i />
              {aiConfig?.configured
                ? `DeepSeek Key 已保存${aiConfig.keyHint ? ` · ${aiConfig.keyHint}` : ''}`
                : '当前使用本地轻量模型'}
            </span>
            <button onClick={openSettings}>
              <Icon name="settings" size={14} />
              模型设置
            </button>
          </div>
        </div>
        <div className="curator-stats">
          <span>
            <strong>{stats?.unique_tracks ?? 0}</strong>
            首历史
          </span>
          <span>
            <strong>{Math.round((stats?.seconds ?? 0) / 60)}</strong>
            分钟
          </span>
          <span>
            <strong>{savedPlaylists.length}</strong>
            份歌单
          </span>
        </div>
      </header>

      <div className="curator-layout">
        <main className="curator-main">
          <section className="curator-prompt-panel">
            <label htmlFor="curator-prompt">描述你想听音乐的场景</label>
            <textarea
              id="curator-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="例如：晚上一个人坐地铁回家，想听安静但有一点节奏的歌"
              rows={4}
            />
            <div className="curator-presets">
              {PROMPT_PRESETS.map((preset) => (
                <button key={preset} onClick={() => setPrompt(preset)}>
                  {preset}
                </button>
              ))}
            </div>
            <button className="curator-generate" onClick={() => void generate()} disabled={generating}>
              {generating ? <span className="play-spinner" /> : <Icon name="compass" size={16} />}
              {generating
                ? aiConfig?.configured
                  ? 'DeepSeek 正在理解场景'
                  : '正在本地分析'
                : '生成场景歌单'}
            </button>
            {error && <p className="curator-error">{error}</p>}
          </section>

          {notice && (
            <p className="curator-notice" role="status">
              {notice}
            </p>
          )}

          {playlist?.items?.length ? (
            <section className="curator-result">
              <div className="curator-result-head">
                <div>
                  <span>
                    {playlist.scene.toUpperCase()} PLAYLIST ·{' '}
                    {source === 'cache'
                      ? 'LOCAL CACHE'
                      : source === 'online'
                        ? 'ONLINE CANDIDATES'
                        : 'SAVED LOCAL'}{' '}
                    ·{' '}
                    {(provider ?? (playlist.model?.startsWith('deepseek') ? 'deepseek' : 'local')) ===
                    'deepseek'
                      ? 'DEEPSEEK'
                      : provider === 'local-fallback'
                        ? 'LOCAL FALLBACK'
                        : 'LOCAL AI'}
                  </span>
                  <h2>{playlist.name}</h2>
                  {resultSummary && <p className="curator-result-summary">{resultSummary}</p>}
                </div>
                <div className="curator-result-actions">
                  <div className="curator-feedback" role="group" aria-label="AI 歌单反馈">
                    <button
                      className={playlist.feedback === 'helpful' ? 'active' : ''}
                      onClick={() => void recordFeedback('helpful')}
                      disabled={savingFeedback}
                      title="这份歌单适合当前场景"
                    >
                      <Icon name="heart" size={13} filled={playlist.feedback === 'helpful'} />
                      合适
                    </button>
                    <button
                      className={playlist.feedback === 'not_for_me' ? 'active' : ''}
                      onClick={() => void recordFeedback('not_for_me')}
                      disabled={savingFeedback}
                      title="这份歌单没有匹配当前场景"
                    >
                      <Icon name="close" size={13} />
                      不合适
                    </button>
                  </div>
                  <button onClick={openEditor}>
                    <Icon name="edit" size={14} />
                    编辑
                  </button>
                  <button onClick={() => void native.exportPlaylist(playlist)}>
                    <Icon name="expand" size={14} />
                    导出
                  </button>
                  <button className="primary" onClick={() => playPlaylist(playlist.id)}>
                    <Icon name="play" size={14} />
                    播放全部
                  </button>
                </div>
              </div>
              {warning && <p className="curator-warning">{warning}</p>}
              <div className="curator-track-grid">
                {playlist.items.map((item, index) => (
                  <button
                    key={item.id}
                    className="curator-track-card"
                    onClick={() => onPlay(queue[index], queue)}
                  >
                    <span
                      className="curator-track-art"
                      style={{
                        backgroundImage: item.cover ? `url(${secureUrl(item.cover, 320)})` : undefined,
                      }}
                    >
                      <span>{String(index + 1).padStart(2, '0')}</span>
                    </span>
                    <strong>{item.name}</strong>
                    <small>{item.artists}</small>
                    <em>{item.reason}</em>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="curator-empty">
              <Icon name="compass" size={28} />
              <h2>等待一次场景描述</h2>
              <p>生成结果会写入本地 SQLite，并保留推荐理由。</p>
            </div>
          )}
        </main>

        <aside className="curator-library">
          <div className="curator-library-head">
            <div>
              <span>LOCAL LIBRARY</span>
              <h2>本地 AI 歌单</h2>
            </div>
            <button onClick={() => void native.openDataFolder()} title="打开本地数据目录">
              <Icon name="library" size={15} />
            </button>
          </div>
          {savedPlaylists.length === 0 ? (
            <p className="curator-library-empty">还没有保存的 AI 歌单</p>
          ) : (
            <div className="curator-playlist-list">
              {savedPlaylists.map((item) => (
                <div key={item.id} className={playlist?.id === item.id ? 'active' : ''}>
                  <button className="curator-playlist-main" onClick={() => void openPlaylist(item.id)}>
                    <strong>{item.name}</strong>
                    <small>
                      {item.track_count ?? 0} 首 ·{' '}
                      {item.feedback === 'helpful'
                        ? '已认可'
                        : item.feedback === 'not_for_me'
                          ? '待调整'
                          : '未反馈'}
                    </small>
                  </button>
                  <button
                    className="curator-playlist-delete"
                    onClick={() => void removePlaylist(item.id)}
                    title="删除歌单"
                  >
                    <Icon name="close" size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {stats?.topTracks?.length ? (
            <section className="curator-history">
              <div className="section-title">
                <span>最近常听</span>
                <span>{stats.sessions} 次</span>
              </div>
              {stats.topTracks.slice(0, 5).map((track) => (
                <button
                  key={track.id}
                  onClick={() => {
                    const historyQueue = stats.topTracks.map((item) => ({
                      ...item,
                      albumId: item.albumId ?? 0,
                    }))
                    onPlay(historyQueue.find((item) => item.id === track.id) ?? historyQueue[0], historyQueue)
                  }}
                >
                  <span
                    className="curator-history-cover"
                    style={{ backgroundImage: track.cover ? `url(${secureUrl(track.cover, 100)})` : undefined }}
                  />
                  <span>
                    <strong>{track.name}</strong>
                    <small>{track.artists}</small>
                  </span>
                  <em>{track.plays}×</em>
                </button>
              ))}
            </section>
          ) : null}
        </aside>
      </div>

      {editorOpen && playlist && (
        <div
          className="curator-editor-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && !savingEditor && setEditorOpen(false)
          }
        >
          <section
            className="curator-editor-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="curator-editor-title"
          >
            <div className="curator-settings-head">
              <div>
                <span>EDIT LOCAL PLAYLIST</span>
                <h2 id="curator-editor-title">编辑本地歌单</h2>
              </div>
              <button
                onClick={() => setEditorOpen(false)}
                title="关闭"
                aria-label="关闭歌单编辑"
                disabled={savingEditor}
              >
                <Icon name="close" size={16} />
              </button>
            </div>

            <label htmlFor="curator-editor-name">歌单名称</label>
            <input
              id="curator-editor-name"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              maxLength={60}
              autoComplete="off"
            />

            <div className="curator-editor-summary">
              <span>曲目与顺序</span>
              <span>{draftItems.length} 首</span>
            </div>
            <div className="curator-editor-tracks">
              {draftItems.map((item, index) => (
                <div className="curator-editor-track" key={item.id}>
                  <span
                    className="curator-editor-cover"
                    style={{
                      backgroundImage: item.cover
                        ? `url(${secureUrl(item.cover, 100)})`
                        : undefined,
                    }}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="curator-editor-track-meta">
                    <strong>{item.name}</strong>
                    <small>{item.artists}</small>
                  </span>
                  <input
                    aria-label={`${item.name} 的推荐理由`}
                    value={item.reason}
                    onChange={(event) => changeDraftReason(item.id, event.target.value)}
                    maxLength={160}
                    placeholder="填写推荐理由"
                  />
                  <span className="curator-editor-track-actions">
                    <button
                      onClick={() => moveDraftItem(index, -1)}
                      disabled={index === 0}
                      title="上移"
                      aria-label={`上移 ${item.name}`}
                    >
                      <Icon name="arrowUp" size={13} />
                    </button>
                    <button
                      onClick={() => moveDraftItem(index, 1)}
                      disabled={index === draftItems.length - 1}
                      title="下移"
                      aria-label={`下移 ${item.name}`}
                    >
                      <Icon name="arrowDown" size={13} />
                    </button>
                    <button
                      className="danger"
                      onClick={() => removeDraftItem(item.id)}
                      disabled={draftItems.length === 1}
                      title="移除歌曲"
                      aria-label={`从歌单移除 ${item.name}`}
                    >
                      <Icon name="close" size={13} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
            <p className="curator-editor-note">
              修改会写回本地 SQLite；原有“合适 / 不合适”反馈将清除，避免与新版本不一致。
            </p>
            {editorError && (
              <p className="curator-settings-error" role="alert">
                {editorError}
              </p>
            )}
            <div className="curator-settings-actions">
              <button onClick={() => setEditorOpen(false)} disabled={savingEditor}>
                取消
              </button>
              <button
                className="primary"
                onClick={() => void savePlaylistEdits()}
                disabled={savingEditor}
              >
                {savingEditor ? '正在保存' : '保存修改'}
              </button>
            </div>
          </section>
        </div>
      )}

      {settingsOpen && (
        <div
          className="curator-settings-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setSettingsOpen(false)}
        >
          <section className="curator-settings-panel" role="dialog" aria-modal="true">
            <div className="curator-settings-head">
              <div>
                <span>DEEPSEEK API</span>
                <h2>模型设置</h2>
              </div>
              <button onClick={() => setSettingsOpen(false)} title="关闭">
                <Icon name="close" size={16} />
              </button>
            </div>
            <label htmlFor="deepseek-key">API Key</label>
            <input
              id="deepseek-key"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                aiConfig?.configured
                  ? `已保存 ${aiConfig.keyHint || 'API Key'}，留空则仅修改模型`
                  : 'sk-...'
              }
              autoComplete="off"
            />
            <label htmlFor="deepseek-model">模型</label>
            <select
              id="deepseek-model"
              value={model}
              onChange={(event) =>
                setModel(event.target.value as 'deepseek-chat' | 'deepseek-reasoner')
              }
            >
              <option value="deepseek-chat">deepseek-chat · 推荐</option>
              <option value="deepseek-reasoner">deepseek-reasoner · 深度推理</option>
            </select>
            <p>
              Key 通过系统安全存储加密保存在本机。启用后，场景描述、候选歌曲、歌手、专辑和歌词摘录会发送到
              DeepSeek 用于本次策展。
            </p>
            {settingsError && <p className="curator-settings-error">{settingsError}</p>}
            <div className="curator-settings-actions">
              {aiConfig?.source === 'secure-storage' && (
                <button className="danger" onClick={() => void clearDeepSeekConfig()} disabled={savingConfig}>
                  清除 Key
                </button>
              )}
              <button onClick={() => setSettingsOpen(false)}>取消</button>
              <button
                className="primary"
                onClick={() => void saveDeepSeekConfig()}
                disabled={savingConfig}
              >
                {savingConfig ? '正在验证' : '保存并测试'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
