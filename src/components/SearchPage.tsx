import { useCallback, useEffect, useRef, useState } from 'react'
import {
  searchAlbums,
  searchArtists,
  searchTracks,
  secureUrl,
  type SearchAlbum,
  type SearchArtist,
  type Track,
} from '../api/ncm'
import { Icon } from './Icon'

type SearchScope = 'songs' | 'artists' | 'albums'
type SearchHistoryItem = { query: string; scope: SearchScope }

type SearchPageProps = {
  query: string
  seed: number
  featuredTracks: Track[]
  onQueryChange: (query: string) => void
  onPlay: (track: Track, queue: Track[]) => void
}

const SEARCH_HISTORY_KEY = 'echofield:search-history'
const SUGGESTIONS: Record<SearchScope, string[]> = {
  songs: ['海阔天空', '晴天', '方圆几里', '富士山下'],
  artists: ['周杰伦', '薛之谦', '陈奕迅', '林俊杰'],
  albums: ['范特西', '意外', '叶惠美', '海阔天空'],
}

function readHistory(): SearchHistoryItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    return parsed
      .map((item): SearchHistoryItem | null => {
        if (typeof item === 'string' && item.trim()) return { query: item.trim(), scope: 'songs' }
        if (
          item &&
          typeof item.query === 'string' &&
          (item.scope === 'songs' || item.scope === 'artists' || item.scope === 'albums')
        ) {
          return { query: item.query.trim(), scope: item.scope }
        }
        return null
      })
      .filter((item): item is SearchHistoryItem => {
        if (!item || !item.query) return false
        const key = `${item.scope}:${item.query}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 16)
  } catch {
    return []
  }
}

function formatDuration(duration: number) {
  if (duration <= 0) return '—'
  const minutes = Math.floor(duration / 60000)
  const seconds = Math.floor((duration % 60000) / 1000)
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function SearchPage({
  query,
  seed,
  featuredTracks,
  onQueryChange,
  onPlay,
}: SearchPageProps) {
  const [scope, setScope] = useState<SearchScope>('songs')
  const [tracks, setTracks] = useState<Track[]>([])
  const [artists, setArtists] = useState<SearchArtist[]>([])
  const [albums, setAlbums] = useState<SearchAlbum[]>([])
  const [featuredArtists, setFeaturedArtists] = useState<SearchArtist[]>([])
  const [featuredAlbums, setFeaturedAlbums] = useState<SearchAlbum[]>([])
  const [history, setHistory] = useState<SearchHistoryItem[]>(readHistory)
  const [searching, setSearching] = useState(false)
  const [completed, setCompleted] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const requestRef = useRef(0)

  useEffect(() => {
    try {
      localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history))
    } catch {
      /* Storage can be unavailable in private windows. */
    }
  }, [history])

  useEffect(() => {
    Promise.all([
      searchArtists('华语', 10).catch(() => []),
      searchAlbums('经典', 12).catch(() => []),
    ]).then(([nextArtists, nextAlbums]) => {
      setFeaturedArtists(nextArtists)
      setFeaturedAlbums(nextAlbums)
    })
  }, [])

  const remember = useCallback((keyword: string, nextScope: SearchScope) => {
    setHistory((current) =>
      [
        { query: keyword, scope: nextScope },
        ...current.filter((item) => item.query !== keyword || item.scope !== nextScope),
      ].slice(0, 16),
    )
  }, [])

  const runSearch = useCallback(
    async (raw: string, nextScope: SearchScope = scope) => {
      const keyword = raw.trim()
      if (!keyword) {
        setCompleted(false)
        inputRef.current?.focus()
        return
      }
      const requestId = ++requestRef.current
      setScope(nextScope)
      setSearching(true)
      setCompleted(false)
      try {
        if (nextScope === 'songs') {
          const next = await searchTracks(keyword, 40)
          if (requestId !== requestRef.current) return
          setTracks(next)
          if (next.length) remember(keyword, nextScope)
        } else if (nextScope === 'artists') {
          const next = await searchArtists(keyword, 24)
          if (requestId !== requestRef.current) return
          setArtists(next)
          if (next.length) remember(keyword, nextScope)
        } else {
          const next = await searchAlbums(keyword, 30)
          if (requestId !== requestRef.current) return
          setAlbums(next)
          if (next.length) remember(keyword, nextScope)
        }
        setCompleted(true)
      } catch {
        if (requestId !== requestRef.current) return
        setTracks([])
        setArtists([])
        setAlbums([])
        setCompleted(true)
      } finally {
        if (requestId === requestRef.current) setSearching(false)
      }
    },
    [remember, scope],
  )

  useEffect(() => {
    if (query.trim()) void runSearch(query, 'songs')
  }, [seed])

  const scopedHistory = history.filter((item) => item.scope === scope)
  const resultCount = scope === 'songs' ? tracks.length : scope === 'artists' ? artists.length : albums.length
  const displayTracks = completed ? tracks : featuredTracks.slice(0, 12)
  const displayArtists = completed ? artists : featuredArtists
  const displayAlbums = completed ? albums : featuredAlbums

  return (
    <section className="search-page">
      <header className="search-page-header">
        <span className="album-page-kicker">NETEASE CLOUD MUSIC</span>
        <div className="search-page-title-row">
          <h1>搜索音乐</h1>
          <form
            className="search-page-form"
            onSubmit={(event) => {
              event.preventDefault()
              void runSearch(query, scope)
            }}
          >
            <Icon name="search" size={18} />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="搜索歌曲、歌手或专辑"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="search-page-clear"
                onClick={() => {
                  onQueryChange('')
                  setCompleted(false)
                  setTracks([])
                  setArtists([])
                  setAlbums([])
                  inputRef.current?.focus()
                }}
                aria-label="清空搜索"
              >
                <Icon name="close" size={14} />
              </button>
            )}
            <button type="submit" disabled={!query.trim() || searching}>
              {searching ? <span className="mini-spinner" /> : '搜索'}
            </button>
          </form>
        </div>
      </header>

      <nav className="search-page-scopes" aria-label="搜索分类">
        {(
          [
            ['songs', '单曲'],
            ['artists', '歌手'],
            ['albums', '专辑'],
          ] as const
        ).map(([nextScope, label]) => (
          <button
            key={nextScope}
            className={scope === nextScope ? 'active' : ''}
            onClick={() => {
              setScope(nextScope)
              if (query.trim()) void runSearch(query, nextScope)
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="search-page-content">
        {!completed && !searching && scopedHistory.length > 0 && (
          <section className="search-recent-strip">
            <span>最近搜索</span>
            <div>
              {scopedHistory.map((item) => (
                <button
                  key={`${item.scope}-${item.query}`}
                  onClick={() => {
                    onQueryChange(item.query)
                    void runSearch(item.query, item.scope)
                  }}
                >
                  {item.query}
                </button>
              ))}
            </div>
          </section>
        )}

        {searching ? (
          <div className="search-page-loading" aria-label="正在搜索">
            {Array.from({ length: 15 }).map((_, index) => (
              <span key={index} />
            ))}
          </div>
        ) : completed && resultCount === 0 ? (
          <div className="search-page-empty">
            <Icon name="search" size={30} />
            <h2>没有找到相关结果</h2>
            <p>换一个关键词或切换分类再试试。</p>
          </div>
        ) : scope === 'songs' ? (
          <>
            <div className="search-section-head">
              <div>
                <span>{completed ? 'SEARCH RESULT' : 'DISCOVER TRACKS'}</span>
                <h2>{completed ? `“${query}”` : '热门单曲'}</h2>
              </div>
              <small>{displayTracks.length} 首</small>
            </div>
            <div className="search-track-grid">
              {displayTracks.map((track) => (
                <button
                  key={track.id}
                  className="search-track-card"
                  onClick={() => onPlay(track, displayTracks)}
                >
                  <span
                    className="search-track-art"
                    style={{ backgroundImage: track.cover ? `url(${secureUrl(track.cover, 480)})` : undefined }}
                  >
                    {!track.cover && <Icon name="music" size={28} />}
                    <span className="search-track-play">
                      <Icon name="play" size={15} />
                    </span>
                  </span>
                  <strong>{track.name}</strong>
                  <small>{track.artists}</small>
                  <span className="search-track-foot">
                    <span>{track.album || '网易云音乐'}</span>
                    <span>{formatDuration(track.duration)}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : scope === 'artists' ? (
          <>
            <div className="search-section-head">
              <div>
                <span>{completed ? 'SEARCH RESULT' : 'FEATURED ARTISTS'}</span>
                <h2>{completed ? `“${query}”` : '热门歌手'}</h2>
              </div>
              <small>{displayArtists.length} 位</small>
            </div>
            <div className="search-artist-grid">
              {displayArtists.map((artist) => (
                <button
                  key={artist.id}
                  className="search-artist-card"
                  onClick={() => {
                    onQueryChange(artist.name)
                    void runSearch(artist.name, 'songs')
                  }}
                >
                  <span
                    className="search-artist-art"
                    style={{ backgroundImage: artist.cover ? `url(${secureUrl(artist.cover, 300)})` : undefined }}
                  >
                    {!artist.cover && <Icon name="user" size={28} />}
                  </span>
                  <strong>{artist.name}</strong>
                  <small>{artist.albumSize > 0 ? `${artist.albumSize} 张专辑` : '网易云歌手'}</small>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="search-section-head">
              <div>
                <span>{completed ? 'SEARCH RESULT' : 'ALBUM COLLECTION'}</span>
                <h2>{completed ? `“${query}”` : '热门专辑'}</h2>
              </div>
              <small>{displayAlbums.length} 张</small>
            </div>
            <div className="search-album-page-grid">
              {displayAlbums.map((album) => (
                <button
                  key={album.id}
                  className="search-album-page-card"
                  onClick={() => {
                    onQueryChange(album.name)
                    void runSearch(album.name, 'songs')
                  }}
                >
                  <span
                    className="search-album-page-art"
                    style={{ backgroundImage: album.cover ? `url(${secureUrl(album.cover, 480)})` : undefined }}
                  >
                    {!album.cover && <Icon name="music" size={30} />}
                  </span>
                  <strong>{album.name}</strong>
                  <small>{album.artists}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {!completed && (
          <div className="search-page-explore">
            <section>
              <span>热门搜索</span>
              <div>
                {SUGGESTIONS[scope].map((item) => (
                  <button
                    key={item}
                    onClick={() => {
                      onQueryChange(item)
                      void runSearch(item, scope)
                    }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </section>
  )
}
