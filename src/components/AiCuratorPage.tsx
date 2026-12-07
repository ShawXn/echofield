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

const PROMPT_PRESETS = [
  '早上坐地铁，想听轻快但不太吵的歌',
  '写代码时循环，不要打断思路',
  '睡前放松，慢一点、温柔一点',
  '跑步和力量训练，需要明显鼓点',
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
        name: `AI · ${result.sceneLabel} · ${new Date().toLocaleDateString('zh-CN')}`,
        query,
        scene: result.scene,
        model: result.model,
        confidence: result.confidence,
        items: result.items,
      })
      setPlaylist(saved)
      setSource(candidateSource)
      await refreshLocalData()
      void native.notify('AI 场景歌单已生成', `${result.sceneLabel} · ${saved.items?.length ?? 0} 首`)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'AI 策展失败')
    } finally {
      setGenerating(false)
    }
  }

  const recordFeedback = async (feedback: 'helpful' | 'not_for_me') => {
    if (!native || !playlist) return
    setSavingFeedback(true)
    try {
      const updated = await native.database.recordCurationFeedback(playlist.id, feedback)
      setPlaylist(updated)
      await refreshLocalData()
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '反馈保存失败')
    } finally {
      setSavingFeedback(false)
    }
  }

  const playPlaylist = async (id: string) => {
    if (!native) return
    const full = await native.database.getPlaylist(id)
    if (!full?.items?.length) return
    setPlaylist(full)
    const queue = full.items.map(nativeItemToTrack)
    onPlay(queue[0], queue)
  }

  const removePlaylist = async (id: string) => {
    if (!native || !window.confirm('删除这份本地 AI 歌单？')) return
    await native.database.deletePlaylist(id)
    if (playlist?.id === id) setPlaylist(null)
    await refreshLocalData()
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
          <span className="album-page-kicker">LOCAL MACHINE LEARNING</span>
          <h1>AI 场景策展</h1>
          <p>结合本地收听历史，为当前场景重排候选歌曲。</p>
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
              {generating ? '正在本地分析' : '生成场景歌单'}
            </button>
            {error && <p className="curator-error">{error}</p>}
          </section>

          {playlist?.items?.length ? (
            <section className="curator-result">
              <div className="curator-result-head">
                <div>
                  <span>
                    {playlist.scene.toUpperCase()} PLAYLIST ·{' '}
                    {source === 'cache' ? 'LOCAL CACHE' : 'ONLINE CANDIDATES'}
                  </span>
                  <h2>{playlist.name}</h2>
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
                  <button className="curator-playlist-main" onClick={() => void playPlaylist(item.id)}>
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
    </section>
  )
}
