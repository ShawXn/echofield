import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import gsap from 'gsap'
import { AudioEngine } from './audio/engine'
import { Visualizer } from './scene/visualizer'
import { AlbumBrowser } from './components/AlbumBrowser'
import { AlbumDetail } from './components/AlbumDetail'
import { AiCuratorPage } from './components/AiCuratorPage'
import { DiscoverPage } from './components/DiscoverPage'
import { SearchPage } from './components/SearchPage'
import {
  checkQr,
  createQr,
  getAccount,
  getDailyRecommendations,
  getLyric,
  getMvUrl,
  getPersonalizedNewSongs,
  getPlaylistTracks,
  getQrKey,
  getUserPlaylists,
  getStream,
  logout,
  searchAlbums,
  searchArtists,
  searchTracks,
  secureUrl,
  type Account,
  type Playlist,
  type SearchAlbum,
  type SearchArtist,
  type Track,
} from './api/ncm'
import { Icon } from './components/Icon'
import {
  findLyricIndex,
  LYRIC_LEAD_SECONDS,
  parseLrc,
  parseYrc,
  type LyricLine,
} from './lyrics/lrc'
import { DEFAULT_PALETTE, tryExtractPalette, type Palette } from './utils/color'
import type { Album } from './data/albums'

type Panel = 'search' | 'library' | 'queue' | null
type RepeatMode = 'off' | 'all' | 'one'
type QrStage = 'loading' | 'waiting' | 'scanned' | 'success' | 'expired' | 'error'
type ExperienceView = 'albums' | 'albumDetail' | 'discover' | 'search' | 'curator' | 'player'
type SearchScope = 'songs' | 'artists' | 'albums'

type QrState = {
  stage: QrStage
  key: string
  image: string
  message: string
}

type LoadPlaylistAlbumsOptions = {
  silent?: boolean
  preserveSelection?: boolean
}

type PlayTrackOptions = {
  openPlayer?: boolean
}

type PlayerTransition = {
  cover: string
  title: string
  artist: string
}

type SearchHistoryItem = {
  query: string
  scope: SearchScope
}

const FAVORITES_KEY = 'echofield:favorites'
const SEARCH_HISTORY_KEY = 'echofield:search-history'
const PUBLIC_DEMO_MODE = import.meta.env.VITE_PUBLIC_DEMO === 'true'
const SEARCH_SUGGESTIONS: Record<SearchScope, string[]> = {
  songs: ['海阔天空', '晴天', '方圆几里', '富士山下'],
  artists: ['周杰伦', '薛之谦', '陈奕迅', '林俊杰'],
  albums: ['范特西', '意外', '叶惠美', '海阔天空'],
}
const BACKDROPS = ['/backgrounds/cloudfield.jpg', '/backgrounds/golden-meadow.jpg']
const INITIAL_ALBUM_INDEX = 0
const LIBRARY_SYNC_INTERVAL_MS = 30_000
const CREDIT_LINE =
  /^(作词|作曲|编曲|制作人|混音|母带|录音|出品|监制|发行|统筹|和声|吉他|贝斯|鼓|弦乐|钢琴|表演者|演唱|原唱|艺人|词|曲)\s*[:：]/i

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const hours = Math.floor(sec / 3600)
  const minutes = Math.floor((sec % 3600) / 60)
  const seconds = Math.floor(sec % 60)
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${minutes}:${String(seconds).padStart(2, '0')}`
}

function readFavorites(): Track[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((track) => Number(track?.id) > 0) : []
  } catch {
    return []
  }
}

function readSearchHistory(): SearchHistoryItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    return parsed
      .map((item): SearchHistoryItem | null => {
        if (typeof item === 'string' && item.trim()) {
          return { query: item.trim(), scope: 'songs' }
        }
        if (
          item &&
          typeof item.query === 'string' &&
          item.query.trim() &&
          (item.scope === 'songs' || item.scope === 'artists' || item.scope === 'albums')
        ) {
          return { query: item.query.trim(), scope: item.scope }
        }
        return null
      })
      .filter((item): item is SearchHistoryItem => {
        if (!item) return false
        const key = `${item.scope}:${item.query}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 12)
  } catch {
    return []
  }
}

function trackInList(list: Track[], id: number): boolean {
  return list.some((track) => track.id === id)
}

function uniqueTracks(tracks: Track[]): Track[] {
  const seen = new Set<number>()
  return tracks.filter((track) => {
    if (!track?.id || seen.has(track.id)) return false
    seen.add(track.id)
    return true
  })
}

function shuffleTracks(tracks: Track[]): Track[] {
  const next = [...tracks]
  for (let index = next.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[next[index], next[swapIndex]] = [next[swapIndex], next[index]]
  }
  return next
}

function albumToTracks(album: Album): Track[] {
  return album.tracks.map((track) => ({
    id: track.id,
    name: track.title,
    artists: album.artist,
    album: album.title,
    albumId: album.albumId ?? 0,
    cover: album.cover,
    duration: track.duration * 1000,
    mvId: track.mvId,
    audio: track.audio,
  }))
}

const PLAYLIST_PALETTES: Array<[string, string]> = [
  ['#436582', '#e3bd82'],
  ['#805a72', '#a7d1c0'],
  ['#655386', '#f0a776'],
  ['#2f6b6d', '#ead27a'],
  ['#7c5038', '#d8b98b'],
  ['#435c45', '#d5c38b'],
]

function buildAlbumsFromTracks(tracks: Track[], sourcePlaylist: Playlist): Album[] {
  const groups = new Map<string, { albumId: number; name: string; cover: string; tracks: Track[] }>()

  tracks.forEach((track) => {
    if (!track.album || !track.cover) return
    const key = track.albumId > 0 ? `id:${track.albumId}` : `name:${track.album}|${track.cover}`
    const group = groups.get(key) ?? {
      albumId: track.albumId,
      name: track.album,
      cover: track.cover,
      tracks: [],
    }
    if (!group.tracks.some((item) => item.id === track.id)) group.tracks.push(track)
    groups.set(key, group)
  })

  return Array.from(groups.entries())
    .map(([key, group], index) => ({
      id: `netease-album-${key}`,
      albumId: group.albumId,
      title: group.name,
      artist: group.tracks[0]?.artists || '网易云音乐',
      year: new Date().getFullYear(),
      genre: '网易云专辑',
      releaseDate: new Date().toISOString().slice(0, 10),
      description: `来自歌单「${sourcePlaylist.name}」的专辑曲目。`,
      cover: secureUrl(group.cover, 800),
      palette: PLAYLIST_PALETTES[index % PLAYLIST_PALETTES.length],
      trackCount: group.tracks.length,
      tracks: group.tracks.map((track) => ({
        id: track.id,
        title: track.name,
        duration: track.duration / 1000,
        mvId: track.mvId,
      })),
    }))
}

async function getAllPlaylistTracks(playlist: Playlist): Promise<Track[]> {
  const pageSize = 500
  const tracks = new Map<number, Track>()
  const expected = playlist.trackCount > 0 ? playlist.trackCount : 10_000

  for (let offset = 0; offset < expected; offset += pageSize) {
    const page = await getPlaylistTracks(playlist.id, pageSize, offset)
    page.forEach((track) => tracks.set(track.id, track))
    if (page.length < pageSize) break
  }

  return Array.from(tracks.values())
}

function albumCatalogSignature(albums: Album[]): string {
  return albums
    .map(
      (album) =>
        `${album.id}:${album.tracks.map((track) => `${track.id}:${track.title}:${track.duration}`).join(',')}`,
    )
    .join('|')
}

function ErrorState({ text }: { text: string }) {
  return (
    <div className="empty-state error-state">
      <span className="state-mark">!</span>
      <p>{text}</p>
    </div>
  )
}

export default function ImmersiveApp() {
  const appRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const mvVideoRef = useRef<HTMLVideoElement | null>(null)
  const vizRef = useRef<Visualizer | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const panelSearchInputRef = useRef<HTMLInputElement | null>(null)
  const lyricViewportRef = useRef<HTMLDivElement | null>(null)
  const activeLyricRef = useRef<HTMLParagraphElement | null>(null)
  const currentRef = useRef<Track | null>(null)
  const retryingRef = useRef(false)
  const playRequestRef = useRef(0)
  const albumLoadRef = useRef(0)
  const searchRequestRef = useRef(0)
  const librarySyncRef = useRef(false)
  const albumCatalogRef = useRef<Album[]>([])
  const albumCatalogSignatureRef = useRef('')
  const activeAlbumIndexRef = useRef(INITIAL_ALBUM_INDEX)
  const albumSourcePlaylistRef = useRef<Playlist | null>(null)
  const selectedAlbumRef = useRef<Album | null>(null)
  const playerTransitionTimerRef = useRef(0)
  const qrScannedAtRef = useRef(0)
  const nextRef = useRef<(() => void) | null>(null)
  const [engine] = useState(() => new AudioEngine())
  const native = window.echofieldNative
  const listeningSessionRef = useRef<{
    track: Track
    startedAt: number
    context: string
  } | null>(null)

  const [view, setView] = useState<ExperienceView>(PUBLIC_DEMO_MODE ? 'discover' : 'albums')
  const [activeAlbumIndex, setActiveAlbumIndex] = useState(INITIAL_ALBUM_INDEX)
  const [selectedAlbum, setSelectedAlbum] = useState<Album | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [scene, setScene] = useState(0)
  const [query, setQuery] = useState('')
  const [searchSeed, setSearchSeed] = useState(0)
  const [results, setResults] = useState<Track[]>([])
  const [artistResults, setArtistResults] = useState<SearchArtist[]>([])
  const [albumResults, setAlbumResults] = useState<SearchAlbum[]>([])
  const [searchScope, setSearchScope] = useState<SearchScope>('songs')
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>(readSearchHistory)
  const [searching, setSearching] = useState(false)
  const [searchCompleted, setSearchCompleted] = useState(false)
  const [homeTracks, setHomeTracks] = useState<Track[]>([])
  const [homeLoading, setHomeLoading] = useState(true)
  const [apiOnline, setApiOnline] = useState<boolean | null>(null)

  const [current, setCurrent] = useState<Track | null>(null)
  const [queue, setQueue] = useState<Track[]>([])
  const [queueIndex, setQueueIndex] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loadingTrack, setLoadingTrack] = useState<number | null>(null)
  const [trialEnd, setTrialEnd] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [playerTransition, setPlayerTransition] = useState<PlayerTransition | null>(null)
  const [mvUrl, setMvUrl] = useState<string | null>(null)
  const [mvLoading, setMvLoading] = useState(false)
  const [repeat, setRepeat] = useState<RepeatMode>('all')
  const [shuffle, setShuffle] = useState(false)
  const [volume, setVolume] = useState(0.85)
  const [muted, setMuted] = useState(false)

  const [lyric, setLyric] = useState<LyricLine[]>([])
  const [palette, setPalette] = useState<Palette>(DEFAULT_PALETTE)
  const [favorites, setFavorites] = useState<Track[]>(readFavorites)

  const [account, setAccount] = useState<Account | null>(null)
  const [appVersion, setAppVersion] = useState('')
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [playlistsLoading, setPlaylistsLoading] = useState(false)
  const [albumCatalog, setAlbumCatalog] = useState<Album[]>([])
  const [albumSourcePlaylist, setAlbumSourcePlaylist] = useState<Playlist | null>(null)
  const [albumLibraryLoading, setAlbumLibraryLoading] = useState(false)
  const [librarySyncing, setLibrarySyncing] = useState(false)
  const [albumDetailLoading, setAlbumDetailLoading] = useState(false)
  const [playlistLoading, setPlaylistLoading] = useState(false)
  const [activePlaylist, setActivePlaylist] = useState<Playlist | null>(null)
  const [playlistTracks, setPlaylistTracks] = useState<Track[]>([])

  const [loginOpen, setLoginOpen] = useState(false)
  const [qr, setQr] = useState<QrState>({
    stage: 'loading',
    key: '',
    image: '',
    message: '正在生成二维码',
  })

  const panelOpen = panel !== null
  const favoriteActive = current ? trackInList(favorites, current.id) : false
  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0
  const isAlbumMode = view === 'albums' || view === 'albumDetail'
  const displayAlbum = selectedAlbum ?? albumCatalog[activeAlbumIndex]
  const albumPreviewTrack = useMemo(() => (displayAlbum ? albumToTracks(displayAlbum)[0] : null), [displayAlbum])
  const displayTrack = current ?? homeTracks[0] ?? null
  const playerTrack = current ?? (isAlbumMode ? albumPreviewTrack : displayTrack)
  const shelfTracks = useMemo(() => {
    if (current) {
      return uniqueTracks([current, ...queue.slice(Math.max(0, queueIndex + 1))]).slice(0, 4)
    }
    return uniqueTracks(homeTracks).slice(0, 4)
  }, [current, homeTracks, queue, queueIndex])

  const showNotice = useCallback((message: string) => setNotice(message), [])

  useEffect(() => {
    currentRef.current = current
  }, [current])

  useEffect(() => {
    let cancelled = false
    setMvUrl(null)
    if (!current?.mvId) {
      setMvLoading(false)
      return
    }

    setMvLoading(true)
    void getMvUrl(current.mvId)
      .then((url) => {
        if (!cancelled) setMvUrl(url)
      })
      .catch((error) => {
        if (!cancelled) setMvUrl(null)
        console.warn('[echofield] mv url failed:', error)
      })
      .finally(() => {
        if (!cancelled) setMvLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [current?.mvId])

  useEffect(() => {
    const video = mvVideoRef.current
    if (!video) return
    if (view === 'player' && playing) void video.play().catch(() => undefined)
    else video.pause()
  }, [mvUrl, playing, view])

  useEffect(() => {
    albumCatalogRef.current = albumCatalog
  }, [albumCatalog])

  useEffect(() => {
    activeAlbumIndexRef.current = activeAlbumIndex
  }, [activeAlbumIndex])

  useEffect(() => {
    albumSourcePlaylistRef.current = albumSourcePlaylist
  }, [albumSourcePlaylist])

  useEffect(() => {
    selectedAlbumRef.current = selectedAlbum
  }, [selectedAlbum])

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites))
    } catch {
      /* Storage can be unavailable in private windows. */
    }
  }, [favorites])

  useEffect(() => {
    if (!native) return
    void native.getInfo().then((info) => setAppVersion(info.version)).catch(() => {})
  }, [native])

  useEffect(() => {
    if (!native) return
    void native.database.listFavorites().then((saved) => {
      setFavorites((current) =>
        uniqueTracks([
          ...current,
          ...saved.map((track) => ({
            id: track.id,
            name: track.name,
            artists: track.artists,
            album: track.album,
            albumId: track.albumId ?? 0,
            cover: track.cover,
            duration: track.duration,
            mvId: track.mvId,
          })),
        ]),
      )
    })
  }, [native])

  useEffect(() => {
    try {
      localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(searchHistory))
    } catch {
      /* Storage can be unavailable in private windows. */
    }
  }, [searchHistory])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 4200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => () => window.clearTimeout(playerTransitionTimerRef.current), [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const viz = new Visualizer(canvas, engine)
    vizRef.current = viz
    return () => {
      viz.dispose()
      vizRef.current = null
    }
  }, [engine])

  useEffect(() => {
    vizRef.current?.setPalette(palette)
  }, [palette])

  useEffect(() => {
    const updateAmbient = () => {
      const visible = !document.hidden && !panelOpen
      const animatedView =
        view === 'player' || view === 'albums' || view === 'albumDetail' || view === 'discover'
      vizRef.current?.setActive(visible && animatedView)
    }
    updateAmbient()
    document.addEventListener('visibilitychange', updateAmbient)
    return () => document.removeEventListener('visibilitychange', updateAmbient)
  }, [panelOpen, view])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as any).__echo = {
      engine,
      get viz() {
        return vizRef.current
      },
    }
  }, [engine])

  const loadHome = useCallback(async () => {
    setHomeLoading(true)
    try {
      const [daily, fresh] = await Promise.all([
        getDailyRecommendations().catch(() => []),
        getPersonalizedNewSongs(40).catch(() => []),
      ])
      const list = shuffleTracks(uniqueTracks([...daily, ...fresh])).slice(0, 30)
      if (list.length === 0) throw new Error('网易云没有返回推荐歌曲')
      setHomeTracks(list)
      setApiOnline(true)
    } catch (error) {
      setApiOnline(false)
      showNotice('网易云接口未连接。请先运行 pnpm api，再刷新页面。')
      console.warn('[echofield] home feed failed:', error)
    } finally {
      setHomeLoading(false)
    }
  }, [showNotice])

  const syncPlaylists = useCallback(
    async (uid: number) => {
      setPlaylistsLoading(true)
      try {
        const lists = await getUserPlaylists(uid)
        setPlaylists(lists)
        setApiOnline(true)
      } catch (error) {
        setNotice('账号已登录，但歌单同步失败，可稍后重新打开音乐库')
        console.warn('[echofield] playlist sync failed:', error)
      } finally {
        setPlaylistsLoading(false)
      }
    },
    [showNotice],
  )

  const refreshAccount = useCallback(async () => {
    try {
      const user = await getAccount()
      setAccount(user)
      setApiOnline(true)
      if (user) void syncPlaylists(user.id)
      else setPlaylists([])
      return user
    } catch (error) {
      setApiOnline(false)
      console.warn('[echofield] account check failed:', error)
      return null
    }
  }, [syncPlaylists])

  const loadAlbumsForPlaylist = useCallback(
    async (playlist: Playlist, options: LoadPlaylistAlbumsOptions = {}) => {
      const { silent = false, preserveSelection = false } = options
      const requestId = ++albumLoadRef.current
      const previousAlbum = preserveSelection
        ? selectedAlbumRef.current ?? albumCatalogRef.current[activeAlbumIndexRef.current]
        : null

      setAlbumSourcePlaylist(playlist)
      if (!silent) {
        albumCatalogSignatureRef.current = ''
        setAlbumCatalog([])
        setActiveAlbumIndex(0)
        setSelectedAlbum(null)
        setAlbumLibraryLoading(true)
        setView('albums')
        setPanel(null)
      }

      try {
        const tracks = await getAllPlaylistTracks(playlist)
        if (requestId !== albumLoadRef.current) return
        const nextAlbums = buildAlbumsFromTracks(tracks, playlist)
        const nextSignature = albumCatalogSignature(nextAlbums)
        if (nextSignature !== albumCatalogSignatureRef.current) {
          albumCatalogSignatureRef.current = nextSignature
          setAlbumCatalog(nextAlbums)
        }

        if (preserveSelection) {
          const nextIndex = previousAlbum
            ? nextAlbums.findIndex((album) => album.id === previousAlbum.id)
            : -1
          setActiveAlbumIndex(
            nextIndex >= 0
              ? nextIndex
              : Math.max(0, Math.min(activeAlbumIndexRef.current, nextAlbums.length - 1)),
          )

          if (selectedAlbumRef.current) {
            const nextSelected = nextAlbums.find((album) => album.id === selectedAlbumRef.current?.id)
            setSelectedAlbum(nextSelected ?? null)
            if (!nextSelected) setView('albums')
          }
        } else {
          setActiveAlbumIndex(0)
        }

        setApiOnline(true)
        if (nextAlbums.length === 0 && !silent) setNotice('这个歌单里暂时没有带专辑封面的歌曲')
        return nextAlbums
      } catch (error) {
        if (requestId !== albumLoadRef.current) return
        if (!silent) setNotice(error instanceof Error ? error.message : '歌单专辑加载失败')
        console.warn('[echofield] playlist albums failed:', error)
        return null
      } finally {
        if (!silent && requestId === albumLoadRef.current) setAlbumLibraryLoading(false)
      }
    },
    [],
  )

  const syncNeteaseLibrary = useCallback(
    async (manual = false) => {
      if (librarySyncRef.current) return
      librarySyncRef.current = true
      if (manual) setLibrarySyncing(true)

      try {
        const user = await getAccount()
        if (!user) {
          setAccount(null)
          setPlaylists([])
          setAlbumSourcePlaylist(null)
          setAlbumCatalog([])
          setSelectedAlbum(null)
          albumCatalogSignatureRef.current = ''
          setView('albums')
          return
        }

        setAccount(user)
        const lists = await getUserPlaylists(user.id)
        setPlaylists(lists)
        setApiOnline(true)

        const source = albumSourcePlaylistRef.current
        if (!source) {
          const target = lists[0]
          if (target) {
            const nextAlbums = await loadAlbumsForPlaylist(target, { silent: true })
            if (manual) {
              setNotice(nextAlbums?.length ? '已与网易云歌单同步' : '歌单里暂时没有可展示的歌曲')
            }
          } else if (manual) {
            setNotice('当前账号还没有可用歌单')
          }
          return
        }

        const refreshedSource = lists.find((playlist) => playlist.id === source.id)
        if (!refreshedSource) {
          setAlbumSourcePlaylist(null)
          setAlbumCatalog([])
          setSelectedAlbum(null)
          setActiveAlbumIndex(0)
          albumCatalogSignatureRef.current = ''
          setView('albums')
          if (manual) setNotice('原歌单已删除，正在切换到其他歌单')
          return
        }

        const nextAlbums = await loadAlbumsForPlaylist(refreshedSource, {
          silent: true,
          preserveSelection: true,
        })
        if (manual) {
          setNotice(nextAlbums?.length ? '已与网易云歌单同步' : '歌单里的歌曲已全部移除')
        }
      } catch (error) {
        setApiOnline(false)
        if (manual) {
          setNotice(error instanceof Error ? error.message : '网易云歌单同步失败')
        }
        console.warn('[echofield] library sync failed:', error)
      } finally {
        librarySyncRef.current = false
        if (manual) setLibrarySyncing(false)
      }
    },
    [loadAlbumsForPlaylist, showNotice],
  )

  useEffect(() => {
    void loadHome()
    void refreshAccount()
  }, [])

  useEffect(() => {
    if (!account) return
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void syncNeteaseLibrary(false)
    }
    window.addEventListener('focus', syncWhenVisible)
    document.addEventListener('visibilitychange', syncWhenVisible)
    return () => {
      window.removeEventListener('focus', syncWhenVisible)
      document.removeEventListener('visibilitychange', syncWhenVisible)
    }
  }, [account, syncNeteaseLibrary])

  useEffect(() => {
    if (!account || (view !== 'albums' && view !== 'albumDetail')) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void syncNeteaseLibrary(false)
    }, LIBRARY_SYNC_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [account, syncNeteaseLibrary, view])

  useEffect(() => {
    if (
      view !== 'albums' ||
      !account ||
      albumSourcePlaylist ||
      albumLibraryLoading ||
      playlists.length === 0
    ) {
      return
    }
    void loadAlbumsForPlaylist(playlists[0])
  }, [
    account,
    albumLibraryLoading,
    albumSourcePlaylist,
    loadAlbumsForPlaylist,
    playlists,
    view,
  ])

  const enterPlayer = useCallback((track: Track) => {
    window.clearTimeout(playerTransitionTimerRef.current)
    setPlayerTransition({
      cover: track.cover ? secureUrl(track.cover, 640) : '',
      title: track.name,
      artist: track.artists,
    })
    playerTransitionTimerRef.current = window.setTimeout(() => {
      setPlayerTransition(null)
    }, 1000)
    setView('player')
    setPanel(null)
    setSelectedAlbum(null)
  }, [])

  const finishListeningSession = useCallback(() => {
    const session = listeningSessionRef.current
    if (!session) return
    listeningSessionRef.current = null
    if (!native) return
    void native.database.recordListening({
      track: session.track,
      startedAt: session.startedAt,
      endedAt: Date.now(),
      playedSeconds: Math.max(0, Math.round(engine.audio.currentTime || 0)),
      context: session.context,
    })
  }, [engine, native])

  useEffect(() => {
    const finish = () => finishListeningSession()
    window.addEventListener('beforeunload', finish)
    return () => {
      window.removeEventListener('beforeunload', finish)
      finish()
    }
  }, [finishListeningSession])

  const playTrack = useCallback(
    async (track: Track, source?: Track[], options: PlayTrackOptions = {}) => {
      const { openPlayer = true } = options
      finishListeningSession()
      listeningSessionRef.current = {
        track,
        startedAt: Date.now(),
        context: query.trim() || view,
      }
      const requestId = ++playRequestRef.current
      const nextQueue = source?.length ? source : trackInList(queue, track.id) ? queue : [track]
      const index = nextQueue.findIndex((item) => item.id === track.id)

      if (openPlayer) {
        if (view === 'player') {
          setView('player')
          setPanel(null)
          setSelectedAlbum(null)
        } else {
          enterPlayer(track)
        }
      }
      setQueue(nextQueue)
      setQueueIndex(index)
      setLoadingTrack(track.id)
      setNotice(null)
      setCurrent(track)
      setTime(0)
      setDuration(track.duration > 0 ? track.duration / 1000 : 0)
      setLyric([])
      setTrialEnd(null)
      setScene(Number(track.id) % BACKDROPS.length)

      try {
        if (track.audio) {
          void tryExtractPalette(track.cover).then((nextPalette) => {
            if (requestId === playRequestRef.current) setPalette(nextPalette)
          })
          await engine.loadAndPlay(track.audio)
          if (requestId !== playRequestRef.current) return
          setLyric([])
          return
        }

        const info = await getStream(track.id)
        if (requestId !== playRequestRef.current) return
        if (!info) {
          setNotice(`《${track.name}》没有可用播放地址，可能受版权或会员限制`)
          setPlaying(false)
          return
        }

        setTrialEnd(info.trialEnd)
        void tryExtractPalette(secureUrl(track.cover, 300)).then((nextPalette) => {
          if (requestId === playRequestRef.current) setPalette(nextPalette)
        })
        await engine.loadAndPlay(info.url)
        if (requestId !== playRequestRef.current) return

        void getLyric(track.id)
          .then((raw) => {
            if (requestId === playRequestRef.current) {
              const parsed = raw.yrc ? parseYrc(raw.yrc) : parseLrc(raw.lrc)
              setLyric(parsed.filter((line) => !CREDIT_LINE.test(line.text)))
            }
          })
          .catch(() => {
            if (requestId === playRequestRef.current) setLyric([])
          })
      } catch (error) {
        if (requestId !== playRequestRef.current) return
        const message = error instanceof Error ? error.message : '未知错误'
        setNotice(`播放失败：${message}`)
        setPlaying(false)
      } finally {
        if (requestId === playRequestRef.current) setLoadingTrack(null)
      }
    },
    [engine, enterPlayer, finishListeningSession, query, queue, view],
  )

  const playNext = useCallback(
    (manual = false) => {
      if (queue.length === 0) return
      if (repeat === 'one' && !manual) {
        void playTrack(queue[Math.max(0, queueIndex)], queue, { openPlayer: false })
        return
      }

      let nextIndex = queueIndex + 1
      if (shuffle && queue.length > 1) {
        do {
          nextIndex = Math.floor(Math.random() * queue.length)
        } while (nextIndex === queueIndex)
      } else if (nextIndex >= queue.length) {
        if (repeat === 'off' && !manual) {
          setPlaying(false)
          return
        }
        nextIndex = 0
      }

      void playTrack(queue[nextIndex], queue, { openPlayer: manual })
    },
    [playTrack, queue, queueIndex, repeat, shuffle],
  )

  const playPrevious = useCallback(() => {
    if (!current) return
    if (engine.audio.currentTime > 3.5) {
      engine.seek(0)
      setTime(0)
      return
    }
    if (queue.length === 0) {
      void playTrack(current)
      return
    }
    const previousIndex = queueIndex <= 0 ? queue.length - 1 : queueIndex - 1
    void playTrack(queue[previousIndex], queue)
  }, [current, engine, playTrack, queue, queueIndex])

  const playAlbumTrack = useCallback(
    (album: Album, trackIndex: number) => {
      const albumQueue = albumToTracks(album)
      const track = albumQueue[trackIndex]
      if (track) void playTrack(track, albumQueue)
    },
    [playTrack],
  )

  const playAlbumFromCarouselSide = useCallback(
    (index: number) => {
      const album = albumCatalog[index]
      if (!album) return
      const albumQueue = albumToTracks(album)
      const track = albumQueue[0]
      if (!track) {
        showNotice('这张专辑暂时没有可播放曲目')
        return
      }
      setActiveAlbumIndex(index)
      void playTrack(track, albumQueue)
    },
    [albumCatalog, playTrack, showNotice],
  )

  const openAlbum = useCallback(
    (index: number) => {
      const album = albumCatalog[index]
      if (!album) return
      setActiveAlbumIndex(index)
      setSelectedAlbum(album)
      setAlbumDetailLoading(false)
      setView('albumDetail')
      setPanel(null)
    },
    [albumCatalog],
  )

  const returnToAlbums = useCallback(() => {
    setView('albums')
    setSelectedAlbum(null)
  }, [])

  const openPersonalPlaylists = useCallback(() => {
    setPanel(null)
    setView('albums')
    setSelectedAlbum(null)
  }, [])

  const openDiscover = useCallback(() => {
    setPanel(null)
    setSelectedAlbum(null)
    setView('discover')
  }, [])

  const openSearch = useCallback(() => {
    setPanel(null)
    setSelectedAlbum(null)
    setView('search')
    setSearchSeed((value) => value + 1)
  }, [])

  const openCurator = useCallback(() => {
    setPanel(null)
    setSelectedAlbum(null)
    setView('curator')
  }, [])

  useEffect(() => {
    nextRef.current = () => playNext(false)
  }, [playNext])

  useEffect(() => {
    const audio = engine.audio
    const onMeta = () => setDuration(audio.duration || 0)
    const onPlay = () => {
      setPlaying(true)
      const track = currentRef.current
      if (native && track) void native.notify('Echofield 正在播放', `${track.name} · ${track.artists}`)
    }
    const onPause = () => setPlaying(false)
    const onEnded = () => {
      setPlaying(false)
      nextRef.current?.()
    }

    const onError = async () => {
      const track = currentRef.current
      if (!track) return
      if (retryingRef.current) {
        setNotice('音频加载失败，请换一首')
        return
      }
      retryingRef.current = true
      setNotice('正在刷新播放地址…')
      try {
        const info = await getStream(track.id)
        if (!info) {
          setNotice('这首歌暂时没有可用播放地址')
          return
        }
        const at = audio.currentTime
        await engine.loadAndPlay(info.url)
        engine.seek(at)
        setTrialEnd(info.trialEnd)
        setNotice(null)
      } catch {
        setNotice('重新获取播放地址失败，请换一首')
      } finally {
        retryingRef.current = false
      }
    }

    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('error', onError)

    const timer = window.setInterval(() => {
      setTime(audio.currentTime || 0)
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration((value) => (Math.abs(value - audio.duration) > 0.8 ? audio.duration : value))
      }
    }, 80)

    return () => {
      window.clearInterval(timer)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('error', onError)
    }
  }, [engine, native])

  useEffect(() => {
    engine.setVolume(muted ? 0 : volume)
  }, [engine, muted, volume])

  useEffect(() => {
    document.title = current
      ? `${playing ? '▶ ' : ''}${current.name} · ${current.artists} — Echofield`
      : 'Echofield · 声场'
  }, [current, playing])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    if (!current) {
      navigator.mediaSession.metadata = null
      return
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: current.name,
      artist: current.artists,
      album: current.album,
      artwork: current.cover ? [{ src: secureUrl(current.cover, 512), sizes: '512x512' }] : [],
    })
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  }, [current, playing])

  const toggle = useCallback(() => {
    if (!current) {
      if (isAlbumMode) {
        if (albumPreviewTrack) void playTrack(albumPreviewTrack, albumToTracks(displayAlbum))
        return
      }
      if (homeTracks[0]) {
        void playTrack(homeTracks[0], homeTracks)
      } else {
        openSearch()
        window.setTimeout(() => {
          document.querySelector<HTMLInputElement>('.search-page-form input')?.focus()
        }, 60)
      }
      return
    }
    if (engine.audio.paused) {
      if (view === 'player') {
        setPanel(null)
        setSelectedAlbum(null)
      } else {
        enterPlayer(current)
      }
      engine.resume().catch(() => setNotice('恢复播放失败'))
    } else {
      engine.pause()
    }
  }, [
    albumPreviewTrack,
    current,
    displayAlbum,
    engine,
    enterPlayer,
    homeTracks,
    isAlbumMode,
    openSearch,
    playTrack,
    view,
  ])

  const toggleFavorite = useCallback(() => {
    if (!current) return
    if (native) void native.database.setFavorite(current, !favoriteActive)
    setFavorites((list) => {
      if (trackInList(list, current.id)) {
        setNotice('已从收藏中移除')
        return list.filter((track) => track.id !== current.id)
      }
      setNotice('已收藏到本地音乐库')
      return [current, ...list]
    })
  }, [current, favoriteActive, native])

  const rememberSearch = useCallback((keyword: string, scope: SearchScope) => {
    setSearchHistory((history) =>
      [
        { query: keyword, scope },
        ...history.filter((item) => item.query !== keyword || item.scope !== scope),
      ].slice(0, 12),
    )
  }, [])

  const runSearch = useCallback(async (raw: string, scope: SearchScope = searchScope) => {
    const keyword = raw.trim()
    setPanel('search')
    if (!keyword) {
      window.setTimeout(() => panelSearchInputRef.current?.focus(), 60)
      return
    }
    const requestId = ++searchRequestRef.current
    setQuery(keyword)
    setSearchScope(scope)
    setSearching(true)
    setSearchCompleted(false)
    setResults([])
    setArtistResults([])
    setAlbumResults([])
    setNotice(null)
    try {
      if (scope === 'songs') {
        const list = await searchTracks(keyword, 30)
        if (requestId !== searchRequestRef.current) return
        setResults(list)
        if (list.length > 0) rememberSearch(keyword, scope)
      } else if (scope === 'artists') {
        const list = await searchArtists(keyword, 20)
        if (requestId !== searchRequestRef.current) return
        setArtistResults(list)
        if (list.length > 0) rememberSearch(keyword, scope)
      } else {
        const list = await searchAlbums(keyword, 20)
        if (requestId !== searchRequestRef.current) return
        setAlbumResults(list)
        if (list.length > 0) rememberSearch(keyword, scope)
      }
      setSearchCompleted(true)
      setApiOnline(true)
    } catch (error) {
      if (requestId !== searchRequestRef.current) return
      setResults([])
      setArtistResults([])
      setAlbumResults([])
      setSearchCompleted(true)
      setApiOnline(false)
      setNotice(error instanceof Error ? error.message : '搜索失败')
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false)
    }
  }, [rememberSearch, searchScope])

  const submitSearch = (event: FormEvent) => {
    event.preventDefault()
    setPanel(null)
    setSelectedAlbum(null)
    setView('search')
    setSearchSeed((value) => value + 1)
  }

  const openPanel = (target: Exclude<Panel, null>) => {
    setPanel((value) => (value === target ? null : target))
    if (target === 'search') window.setTimeout(() => panelSearchInputRef.current?.focus(), 60)
  }

  const loadPlaylist = useCallback(async (playlist: Playlist) => {
    setActivePlaylist(playlist)
    setPlaylistLoading(true)
    setPlaylistTracks([])
    try {
      const tracks = await getAllPlaylistTracks(playlist)
      setPlaylistTracks(tracks)
      setApiOnline(true)
    } catch (error) {
      setActivePlaylist(null)
      setNotice(error instanceof Error ? error.message : '歌单加载失败')
    } finally {
      setPlaylistLoading(false)
    }
  }, [])

  const beginLogin = useCallback(async () => {
    setLoginOpen(true)
    qrScannedAtRef.current = 0
    setQr({ stage: 'loading', key: '', image: '', message: '正在生成二维码' })
    try {
      const key = await getQrKey()
      if (!key) throw new Error('未获取到登录二维码')
      const image = await createQr(key)
      setQr({ stage: 'waiting', key, image: image.img, message: '请使用网易云音乐 App 扫码' })
      setApiOnline(true)
    } catch (error) {
      setQr({
        stage: 'error',
        key: '',
        image: '',
        message: error instanceof Error ? error.message : '二维码生成失败',
      })
    }
  }, [])

  useEffect(() => {
    if (!loginOpen || !qr.key || qr.stage === 'expired' || qr.stage === 'error' || qr.stage === 'success') return

    let cancelled = false
    let polling = false
    let timer = 0
    let consecutiveErrors = 0

    const poll = async () => {
      if (cancelled || polling) return
      polling = true
      try {
        const status = await checkQr(qr.key)
        if (cancelled) return
        consecutiveErrors = 0
        if (status.code === 803) {
          setQr((value) => ({ ...value, stage: 'success', message: '登录成功，正在读取账号' }))
          void (async () => {
            for (let attempt = 0; attempt < 4; attempt++) {
              const user = await refreshAccount()
              if (user) {
                setLoginOpen(false)
                setNotice(`已登录：${user.nickname}`)
                void loadHome()
                return
              }
              await new Promise((resolve) => window.setTimeout(resolve, 700))
            }
            setQr((value) => ({
              ...value,
              stage: 'error',
              message: '扫码成功，但账号信息读取失败。请重新登录或检查网络。',
            }))
          })()
          return
        }
        if (status.code === 800) {
          setQr((value) => ({ ...value, stage: 'expired', message: '二维码已过期，请重新生成' }))
          return
        }
        if (status.code === 802) {
          qrScannedAtRef.current = Date.now()
          setQr((value) => ({ ...value, stage: 'scanned', message: '已扫码，请在手机上确认登录' }))
        } else if (qrScannedAtRef.current) {
          const scannedFor = Date.now() - qrScannedAtRef.current
          if (scannedFor > 45_000) {
            setQr((value) => ({
              ...value,
              stage: 'expired',
              message: '扫码后未完成确认，请重新生成二维码',
            }))
            return
          }
          setQr((value) => ({
            ...value,
            stage: 'scanned',
            message: '已扫码，请在手机上确认登录',
          }))
        } else {
          setQr((value) => ({ ...value, stage: 'waiting', message: '请使用网易云音乐 App 扫码' }))
        }
        timer = window.setTimeout(poll, qrScannedAtRef.current ? 2800 : 2200)
      } catch (error) {
        consecutiveErrors += 1
        if (!cancelled && consecutiveErrors >= 3) {
          setQr((value) => ({
            ...value,
            stage: 'error',
            message: error instanceof Error ? error.message : '登录状态检查失败',
          }))
          return
        }
        if (!cancelled) timer = window.setTimeout(poll, 3000)
      } finally {
        polling = false
      }
    }

    timer = window.setTimeout(poll, 900)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [loadHome, loginOpen, qr.key, refreshAccount])

  const signOut = useCallback(async () => {
    try {
      await logout()
    } finally {
      setAccount(null)
      setPlaylists([])
      setActivePlaylist(null)
      setPlaylistTracks([])
      setAlbumCatalog([])
      setAlbumSourcePlaylist(null)
      setAlbumLibraryLoading(false)
      setSelectedAlbum(null)
      setView('albums')
      setNotice('已退出网易云账号')
    }
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    try {
      navigator.mediaSession.setActionHandler('play', () => void engine.resume())
      navigator.mediaSession.setActionHandler('pause', () => engine.pause())
      navigator.mediaSession.setActionHandler('previoustrack', playPrevious)
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext(true))
    } catch {
      /* Partial Media Session implementations are ignored. */
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler('play', null)
        navigator.mediaSession.setActionHandler('pause', null)
        navigator.mediaSession.setActionHandler('previoustrack', null)
        navigator.mediaSession.setActionHandler('nexttrack', null)
      } catch {
        /* noop */
      }
    }
  }, [engine, playNext, playPrevious])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const editing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'BUTTON' ||
        target?.isContentEditable

      if (event.key === '/' && !editing) {
        event.preventDefault()
        openSearch()
        window.setTimeout(() => {
          document.querySelector<HTMLInputElement>('.search-page-form input')?.focus()
        }, 40)
        return
      }
      if (editing) return
      if (event.code === 'Space') {
        event.preventDefault()
        toggle()
      } else if (event.key === 'ArrowLeft' && current) {
        const nextTime = Math.max(0, engine.audio.currentTime - 5)
        engine.seek(nextTime)
        setTime(nextTime)
      } else if (event.key === 'ArrowRight' && current) {
        const nextTime = Math.min(duration || engine.audio.duration || 0, engine.audio.currentTime + 5)
        engine.seek(nextTime)
        setTime(nextTime)
      } else if (event.key.toLowerCase() === 'm') {
        setMuted((value) => !value)
      } else if (event.key.toLowerCase() === 'q') {
        openPanel('queue')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [current, duration, engine, openSearch, toggle])

  const lyricTime = time + LYRIC_LEAD_SECONDS
  const lyricIndex = useMemo(() => findLyricIndex(lyric, lyricTime), [lyric, lyricTime])

  useEffect(() => {
    const viewport = lyricViewportRef.current
    const line = activeLyricRef.current
    if (!viewport) return
    if (!line) {
      viewport.scrollTop = 0
      return
    }
    const target = Math.max(
      0,
      line.offsetTop - viewport.clientHeight / 2 + line.offsetHeight / 2,
    )
    gsap.to(viewport, {
      scrollTop: target,
      duration: 0.72,
      ease: 'power3.out',
      overwrite: true,
    })
    return () => {
      gsap.killTweensOf(viewport)
    }
  }, [current?.id, lyricIndex, lyric.length])

  const queueTitle =
    activePlaylist?.name ??
    (panel === 'queue'
      ? '播放队列'
      : panel === 'search'
        ? '搜索'
        : panel === 'library'
          ? '音乐库'
          : '今日推荐')
  const searchResultCount =
    searchScope === 'songs'
      ? results.length
      : searchScope === 'artists'
        ? artistResults.length
        : albumResults.length
  const scopedSearchHistory = searchHistory
    .filter((item) => item.scope === searchScope)
    .slice(0, 8)
  const activeSearchSuggestions = SEARCH_SUGGESTIONS[searchScope]
  const searchStartCopy =
    searchScope === 'songs'
      ? { title: '搜索网易云单曲', description: '输入歌名、歌手或关键词', popular: '热门单曲' }
      : searchScope === 'artists'
        ? { title: '搜索网易云歌手', description: '输入歌手名或关键词', popular: '热门歌手' }
        : { title: '搜索网易云专辑', description: '输入专辑名或歌手名', popular: '热门专辑' }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const node = appRef.current
    if (!node) return
    const x = event.clientX / Math.max(1, window.innerWidth) - 0.5
    const y = event.clientY / Math.max(1, window.innerHeight) - 0.5
    node.style.setProperty('--pointer-x', x.toFixed(3))
    node.style.setProperty('--pointer-y', y.toFixed(3))
  }

  const renderTrackRows = (tracks: Track[], source: Track[], emptyText: string) => {
    if (tracks.length === 0) {
      return (
        <div className="empty-state">
          <Icon name="music" size={22} />
          <p>{emptyText}</p>
        </div>
      )
    }

    return (
      <ol className="track-rows">
        {tracks.map((track, index) => {
          const active = current?.id === track.id
          const loading = loadingTrack === track.id
          return (
            <li key={`${track.id}-${index}`}>
              <button
                className={`track-row${active ? ' active' : ''}`}
                onClick={() => void playTrack(track, source)}
                aria-label={`播放 ${track.name}`}
              >
                <span className="track-index">
                  {loading ? (
                    <span className="mini-spinner" />
                  ) : active && playing ? (
                    <span className="equalizer" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    String(index + 1).padStart(2, '0')
                  )}
                </span>
                <span className="track-copy">
                  <span className="track-name">{track.name}</span>
                  <span className="track-artist">{track.artists}</span>
                </span>
                {trackInList(favorites, track.id) && <Icon name="heart" size={13} filled className="row-heart" />}
                <span className="track-duration">{track.duration > 0 ? fmt(track.duration / 1000) : '—'}</span>
              </button>
            </li>
          )
        })}
      </ol>
    )
  }

  const renderSearchSongRows = (tracks: Track[]) => (
    <ol className="search-song-list">
      {tracks.map((track) => {
        const active = current?.id === track.id
        const loading = loadingTrack === track.id
        return (
          <li key={track.id}>
            <button
              className={`search-song-row${active ? ' active' : ''}`}
              onClick={() => void playTrack(track, tracks)}
            >
              <span
                className="search-song-cover"
                style={{
                  backgroundImage: track.cover ? `url(${secureUrl(track.cover, 100)})` : undefined,
                }}
              >
                {!track.cover && <Icon name="music" size={16} />}
              </span>
              <span className="search-song-copy">
                <strong>
                  {track.name}
                  {track.mvId ? <em className="search-mv-badge">MV</em> : null}
                </strong>
                <small>
                  {track.artists}
                  {track.album ? ` · ${track.album}` : ''}
                </small>
              </span>
              {loading ? (
                <span className="mini-spinner" />
              ) : (
                <span className="search-song-duration">
                  {track.duration > 0 ? fmt(track.duration / 1000) : '—'}
                </span>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )

  const renderSearchArtistRows = (artists: SearchArtist[]) => (
    <div className="search-artist-list">
      {artists.map((artist) => (
        <button
          key={artist.id}
          className="search-artist-row"
          onClick={() => void runSearch(artist.name, 'songs')}
        >
          <span
            className="search-artist-avatar"
            style={{
              backgroundImage: artist.cover ? `url(${secureUrl(artist.cover, 120)})` : undefined,
            }}
          >
            {!artist.cover && <Icon name="user" size={18} />}
          </span>
          <span className="search-result-copy">
            <strong>{artist.name}</strong>
            <small>{artist.albumSize > 0 ? `${artist.albumSize} 张专辑` : '网易云音乐人'}</small>
          </span>
          <span className="search-result-action">歌曲</span>
        </button>
      ))}
    </div>
  )

  const renderSearchAlbumRows = (albums: SearchAlbum[]) => (
    <div className="search-album-grid">
      {albums.map((album) => (
        <button
          key={album.id}
          className="search-album-card"
          onClick={() => void runSearch(album.name, 'songs')}
        >
          <span
            className="search-album-cover"
            style={{
              backgroundImage: album.cover ? `url(${secureUrl(album.cover, 220)})` : undefined,
            }}
          >
            {!album.cover && <Icon name="music" size={20} />}
          </span>
          <strong>{album.name}</strong>
          <small>{album.artists}</small>
        </button>
      ))}
    </div>
  )

  const primaryCover = displayTrack?.cover ? `url(${secureUrl(displayTrack.cover, 640)})` : undefined

  return (
    <div
      ref={appRef}
      className={`app immersive${panelOpen ? ' panel-open' : ''}${current ? ' has-track' : ''}${isAlbumMode ? ' album-mode' : ''}${view === 'discover' ? ' discover-mode' : ''}${view === 'curator' ? ' curator-mode' : ''}${view === 'search' ? ' search-mode' : ''}${mvUrl ? ' mv-mode' : ''}`}
      style={
        {
          '--accent': palette.a,
          '--accent-2': palette.b,
          '--progress': `${progress}%`,
          '--pointer-x': 0,
          '--pointer-y': 0,
        } as CSSProperties
      }
      onPointerMove={handlePointerMove}
    >
      <div className="backdrop" aria-hidden="true">
        <div
          className={`backdrop-layer back-0${scene === 0 ? ' visible' : ''}`}
          style={{ backgroundImage: `url(${BACKDROPS[0]})` }}
        />
        <div
          className={`backdrop-layer back-1${scene === 1 ? ' visible' : ''}`}
          style={{ backgroundImage: `url(${BACKDROPS[1]})` }}
        />
        <div className="backdrop-wash" />
        <div className="haze haze-one" />
        <div className="haze haze-two" />
        <div className="backdrop-grain" />
      </div>

      {view === 'player' && mvUrl && (
        <div className={`mv-stage${playing ? ' playing' : ' paused'}`} aria-hidden="true">
          <div className="mv-parallax">
            <video
              key={mvUrl}
              ref={mvVideoRef}
              className="mv-video"
              src={mvUrl}
              poster={current?.cover ? secureUrl(current.cover, 960) : undefined}
              autoPlay={playing}
              muted
              loop
              playsInline
              preload="auto"
              onError={() => setMvUrl(null)}
            />
          </div>
          <div className="mv-grade" />
          <div className="mv-grain" />
        </div>
      )}

      <canvas ref={canvasRef} className="ambient-canvas" />
      <div className="cinematic-vignette" />

      <header className="topbar">
        <button
          className="brand"
          onClick={openPersonalPlaylists}
          aria-label="打开我的歌单首页"
        >
          <span className="brand-mark" />
          <span className="brand-name">ECHOFIELD</span>
          <span className="brand-sub">声场</span>
        </button>

        <nav className="top-nav" aria-label="主导航">
          <button
            className={view === 'player' && !panel ? 'active' : ''}
            onClick={() => {
              setView('player')
              setSelectedAlbum(null)
              setPanel(null)
            }}
          >
            声场
          </button>
          <button
            className={isAlbumMode && !panel ? 'active' : ''}
            onClick={openPersonalPlaylists}
          >
            我的歌单
          </button>
          <button className={view === 'discover' && !panel ? 'active' : ''} onClick={openDiscover}>
            发现
          </button>
          <button className={view === 'search' && !panel ? 'active' : ''} onClick={openSearch}>
            搜索
          </button>
          {native && (
            <button className={view === 'curator' && !panel ? 'active' : ''} onClick={openCurator}>
              AI 策展
            </button>
          )}
        </nav>

        <form className="search" onSubmit={submitSearch}>
          <Icon name="search" size={15} />
          <input
            ref={searchInputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => {
              if (view !== 'search') {
                setPanel(null)
                setSelectedAlbum(null)
                setView('search')
              }
            }}
            placeholder="搜索网易云音乐"
            spellCheck={false}
            aria-label="搜索网易云音乐"
          />
          <kbd>/</kbd>
        </form>

        <div className="top-actions">
          <span className={`source-status${apiOnline === false ? ' offline' : ''}`}>
            <i />
            <span>
              {apiOnline === false ? '接口离线' : account ? '网易云已登录' : '网易云在线'}
              {appVersion ? ` · v${appVersion}` : ''}
            </span>
          </span>
          <button
            className="chrome-button"
            onClick={() => setScene((value) => (value + 1) % BACKDROPS.length)}
            title="切换背景"
          >
            <Icon name="wallpaper" size={17} />
          </button>
          <button
            className="chrome-button account-button"
            onClick={() => (account ? openPersonalPlaylists() : void beginLogin())}
            title={account ? '打开我的歌单' : '登录网易云'}
          >
            {account?.avatar ? <img src={secureUrl(account.avatar, 96)} alt="" /> : <Icon name="user" size={17} />}
          </button>
        </div>
      </header>

      {panel && (
        <aside className="side-panel">
          <div className="panel-head">
            <div>
              <span className="panel-kicker">
                {panel === 'search'
                  ? 'NETEASE SEARCH'
                  : panel === 'library'
                    ? 'YOUR LIBRARY'
                    : 'UP NEXT'}
              </span>
              <h2>{queueTitle}</h2>
            </div>
            <button className="icon-button close-panel" onClick={() => setPanel(null)} title="收起面板">
              <Icon name="close" />
            </button>
          </div>

          {panel === 'search' && (
            <form
              className="panel-search-form"
              onSubmit={(event) => {
                event.preventDefault()
                void runSearch(query, searchScope)
              }}
            >
              <Icon name="search" size={16} />
              <input
                ref={panelSearchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={
                  searchScope === 'songs'
                    ? '搜索单曲、歌手或关键词'
                    : searchScope === 'artists'
                      ? '搜索歌手'
                      : '搜索专辑'
                }
                spellCheck={false}
                aria-label="搜索网易云音乐"
              />
              {query && (
                <button
                  type="button"
                  className="panel-search-clear"
                  onClick={() => {
                    setQuery('')
                    setResults([])
                    setArtistResults([])
                    setAlbumResults([])
                    setSearchCompleted(false)
                    panelSearchInputRef.current?.focus()
                  }}
                  aria-label="清空搜索"
                >
                  <Icon name="close" size={13} />
                </button>
              )}
              <button type="submit" className="panel-search-submit" disabled={!query.trim() || searching}>
                搜索
              </button>
            </form>
          )}

          {panel === 'search' && (
            <div className="panel-body search-panel-body">
              <div className="search-scopes" role="tablist" aria-label="搜索类型">
                {(
                  [
                    ['songs', '单曲'],
                    ['artists', '歌手'],
                    ['albums', '专辑'],
                  ] as const
                ).map(([scope, label]) => (
                  <button
                    key={scope}
                    className={searchScope === scope ? 'active' : ''}
                    onClick={() => {
                      setSearchScope(scope)
                      if (query.trim()) void runSearch(query, scope)
                    }}
                    role="tab"
                    aria-selected={searchScope === scope}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {searching ? (
                <div className="loading-rows" aria-label="正在搜索">
                  {Array.from({ length: 7 }).map((_, index) => (
                    <span key={index} />
                  ))}
                </div>
              ) : searchCompleted && searchResultCount > 0 ? (
                <>
                  <div className="panel-summary">
                    <span>“{query}”</span>
                    <span>{searchResultCount} 个结果</span>
                  </div>
                  {searchScope === 'songs'
                    ? renderSearchSongRows(results)
                    : searchScope === 'artists'
                      ? renderSearchArtistRows(artistResults)
                      : renderSearchAlbumRows(albumResults)}
                </>
              ) : searchCompleted ? (
                <ErrorState text="没有找到相关结果，换个关键词或分类试试。" />
              ) : (
                <div className="search-start">
                  <Icon
                    name={
                      searchScope === 'artists'
                        ? 'user'
                        : searchScope === 'albums'
                          ? 'library'
                          : 'search'
                    }
                    size={26}
                  />
                  <h3>{searchStartCopy.title}</h3>
                  <p>{searchStartCopy.description}</p>

                  {scopedSearchHistory.length > 0 && (
                    <section className="search-suggestion-group">
                      <span className="search-suggestion-label">最近搜索</span>
                      <div className="suggestions">
                        {scopedSearchHistory.map((item) => (
                          <button
                            key={`${item.scope}-${item.query}`}
                            onClick={() => void runSearch(item.query, item.scope)}
                          >
                            {item.query}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="search-suggestion-group">
                    <span className="search-suggestion-label">{searchStartCopy.popular}</span>
                    <div className="suggestions">
                      {activeSearchSuggestions.map((item) => (
                        <button key={item} onClick={() => void runSearch(item, searchScope)}>
                          {item}
                        </button>
                      ))}
                    </div>
                  </section>
                  <div className="search-shortcut-note">
                    <kbd>/</kbd>
                    <span>快速搜索</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {panel === 'library' && (
            <div className="panel-body">
              {activePlaylist ? (
                <>
                  <div className="back-row">
                    <button
                      className="icon-button"
                      onClick={() => {
                        setActivePlaylist(null)
                        setPlaylistTracks([])
                      }}
                      title="返回歌单"
                    >
                      <Icon name="chevronLeft" />
                    </button>
                    <span>{activePlaylist.trackCount} 首歌曲</span>
                  </div>
                  {playlistLoading ? (
                    <div className="loading-rows" aria-label="正在加载歌单">
                      {Array.from({ length: 7 }).map((_, index) => (
                        <span key={index} />
                      ))}
                    </div>
                  ) : (
                    renderTrackRows(playlistTracks, playlistTracks, '这个歌单暂时没有歌曲')
                  )}
                </>
              ) : (
                <>
                  {account ? (
                    <div className="account-card">
                      <img src={secureUrl(account.avatar, 120)} alt="" />
                      <div>
                        <strong>{account.nickname}</strong>
                        <span>{account.vipType > 0 ? '黑胶 VIP' : '网易云音乐用户'}</span>
                      </div>
                      <button className="icon-button" onClick={() => void signOut()} title="退出登录">
                        <Icon name="logout" size={16} />
                      </button>
                    </div>
                  ) : (
                    <button className="login-strip" onClick={() => void beginLogin()}>
                      <span className="login-strip-icon">
                        <Icon name="login" />
                      </span>
                      <span>
                        <strong>登录网易云音乐</strong>
                        <small>扫码同步歌单与会员权限</small>
                      </span>
                    </button>
                  )}

                  {favorites.length > 0 && (
                    <section className="panel-section">
                      <div className="section-title">
                        <span>本地收藏</span>
                        <span>{favorites.length}</span>
                      </div>
                      {renderTrackRows(favorites, favorites, '还没有收藏歌曲')}
                    </section>
                  )}

                  {account && (
                    <section className="panel-section">
                      <div className="section-title">
                        <span>我的歌单</span>
                        <span>{playlists.length}</span>
                      </div>
                      <div className="playlist-rows">
                        {playlists.map((playlist) => (
                          <button key={playlist.id} className="playlist-row" onClick={() => void loadPlaylist(playlist)}>
                            <span
                              className="playlist-cover"
                              style={{
                                backgroundImage: playlist.cover ? `url(${secureUrl(playlist.cover, 120)})` : undefined,
                              }}
                            />
                            <span className="playlist-copy">
                              <strong>{playlist.name}</strong>
                              <small>{playlist.trackCount} 首</small>
                            </span>
                            <span className="row-arrow">›</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {panel === 'queue' && (
            <div className="panel-body">
              <div className="panel-summary">
                <span>{queue.length > 0 ? `${Math.max(0, queueIndex + 1)} / ${queue.length}` : '空队列'}</span>
                <button className="text-button" onClick={() => setShuffle((value) => !value)}>
                  <Icon name="shuffle" size={14} />
                  {shuffle ? '随机开启' : '顺序播放'}
                </button>
              </div>
              {renderTrackRows(queue, queue, '从推荐或搜索中播放一首歌')}
            </div>
          )}
        </aside>
      )}

      {view === 'albums' && (
        account ? (
          albumCatalog.length > 0 ? (
            <AlbumBrowser
              albums={albumCatalog}
              activeIndex={Math.min(activeAlbumIndex, albumCatalog.length - 1)}
              initialIndex={Math.min(activeAlbumIndex, albumCatalog.length - 1)}
              playlists={playlists}
              selectedPlaylistId={albumSourcePlaylist?.id}
              syncing={librarySyncing}
              onPlaylistChange={(playlistId) => {
                const playlist = playlists.find((item) => item.id === playlistId)
                if (playlist) void loadAlbumsForPlaylist(playlist)
              }}
              onSync={() => void syncNeteaseLibrary(true)}
              onActiveChange={setActiveAlbumIndex}
              onOpen={(index) => void openAlbum(index)}
              onSideOpen={playAlbumFromCarouselSide}
            />
          ) : (
            <section className="playlist-gate">
              <span className="album-page-kicker">YOUR NETEASE PLAYLISTS</span>
              <h1>
                {albumLibraryLoading || playlistsLoading || (playlists.length > 0 && !albumSourcePlaylist)
                  ? '正在整理歌曲专辑'
                  : playlists.length === 0
                    ? '还没有可用歌单'
                    : '没有找到专辑封面'}
              </h1>
              <p>
                {albumLibraryLoading || playlistsLoading
                  ? '正在读取歌单曲目，并使用每首歌对应的网易云专辑封面。'
                  : playlists.length === 0
                    ? '登录后创建或收藏的歌单会出现在这里。'
                    : '尝试切换其他歌单，或重新同步数据。'}
              </p>
              {!albumLibraryLoading && !playlistsLoading && playlists.length > 0 && (
                <button
                  onClick={() => void syncNeteaseLibrary(true)}
                  disabled={librarySyncing}
                >
                  <Icon name="refresh" size={15} />
                  {librarySyncing ? '同步中' : '重新同步'}
                </button>
              )}
            </section>
          )
        ) : (
          <section className="playlist-gate">
            <span className="album-page-kicker">PERSONAL PLAYLISTS</span>
            <h1>登录后浏览个人歌单</h1>
            <p>每个浏览器会独立保存自己的网易云登录态。</p>
            <button onClick={() => void beginLogin()}>
              <Icon name="login" size={15} />
              扫码登录网易云
            </button>
          </section>
        )
      )}

      {view === 'albumDetail' && selectedAlbum && (
        <AlbumDetail
          album={selectedAlbum}
          loading={albumDetailLoading}
          currentTrackId={current?.id}
          onBack={returnToAlbums}
          onPlayTrack={playAlbumTrack}
        />
      )}

      {view === 'discover' && (
        <DiscoverPage
          tracks={homeTracks}
          loading={homeLoading}
          online={apiOnline}
          onPlay={(track, queue) => void playTrack(track, queue)}
          onRefresh={() => void loadHome()}
        />
      )}

      {view === 'search' && (
        <SearchPage
          query={query}
          seed={searchSeed}
          featuredTracks={homeTracks}
          onQueryChange={setQuery}
          onPlay={(track, queue) => void playTrack(track, queue)}
        />
      )}

      {view === 'curator' && (
        <AiCuratorPage
          featuredTracks={homeTracks}
          onPlay={(track, queue) => void playTrack(track, queue)}
        />
      )}

      {view === 'player' && (
        <main className="immersive-stage">
          <section className="lyric-stage">
          {current ? (
            <>
              <div className="playing-meta">
                <span>{playing ? 'NOW PLAYING' : 'PAUSED'}</span>
                <i />
                <span>
                  {current.artists}
                  {current.album ? ` · ${current.album}` : ''}
                </span>
              </div>
              <div className="lyric-composition">
                <div ref={lyricViewportRef} className="lyric-viewport">
                  <div className="lyric-track">
                    {lyric.length > 0 ? (
                      lyric.map((line, index) => {
                        const active = index === lyricIndex
                        const characters = active ? Array.from(line.text) : []
                        return (
                          <p
                            key={`${line.time}-${line.text}`}
                            ref={active ? activeLyricRef : undefined}
                            className={`lyric-row${active ? ' active' : ''}`}
                            aria-current={active ? 'true' : undefined}
                          >
                            {active ? (
                              <>
                                <span
                                  key={line.time}
                                  className="smoke-line"
                                  data-text={line.text}
                                  aria-label={line.text}
                                >
                                  {characters.map((char, charIndex) => (
                                      <span
                                        key={`${char}-${charIndex}`}
                                        className="smoke-char"
                                        style={
                                          {
                                            '--smoke-delay': `${Math.min(charIndex, 16) * 12}ms`,
                                          } as CSSProperties
                                        }
                                        aria-hidden="true"
                                      >
                                        <span
                                          className="smoke-wisp"
                                          data-char={char === ' ' ? '\u00a0' : char}
                                        />
                                        <span className="smoke-core">{char === ' ' ? '\u00a0' : char}</span>
                                      </span>
                                  ))}
                                </span>
                              </>
                            ) : (
                              line.text
                            )}
                          </p>
                        )
                      })
                    ) : (
                      <p
                        ref={activeLyricRef}
                        className="lyric-row active"
                      >
                        <span className="smoke-line" data-text={current.name}>
                          {current.name}
                        </span>
                        <span className="lyric-no-copy">{current.artists} · 暂无歌词</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="splash-copy">
              <span className="splash-kicker">PRIVATE VISUAL RADIO</span>
              <h1>
                Echo<span>field</span>
              </h1>
              <p>{displayTrack ? '点击右侧封面开始播放' : '正在准备今日声音'}</p>
              <button onClick={toggle} disabled={!displayTrack}>
                <Icon name="play" size={15} />
                {displayTrack ? `播放 ${displayTrack.name}` : '载入推荐'}
              </button>
            </div>
          )}
          </section>
        </main>
      )}

      {view === 'player' && <aside className={`cover-shelf${panelOpen ? ' panel-blocked' : ''}`} aria-label="3D 唱片架">
        <div className="cover-stack">
          <button
            className="cover-card cover-front"
            style={{ backgroundImage: primaryCover }}
            onClick={() => displayTrack && void playTrack(displayTrack, shelfTracks.length ? shelfTracks : homeTracks)}
            disabled={!displayTrack}
            aria-label={displayTrack ? `播放 ${displayTrack.name}` : '暂无歌曲'}
          >
            {!primaryCover && <Icon name="music" size={44} />}
            <span className="cover-shine" />
          </button>
        </div>
        {trialEnd !== null && (
          <div className="trial-note">
            <span>试听</span>
            {fmt(trialEnd)}
          </div>
        )}
      </aside>}

      {playerTransition && (
        <div className="player-transition" aria-hidden="true">
          <span className="player-transition-beam" />
          <div
            className="player-transition-art"
            style={{
              backgroundImage: playerTransition.cover
                ? `url("${playerTransition.cover}")`
                : undefined,
            }}
          >
            {!playerTransition.cover && <Icon name="music" size={54} />}
            <span className="player-transition-shine" />
          </div>
          <div className="player-transition-copy">
            <strong>{playerTransition.title}</strong>
            <span>{playerTransition.artist}</span>
          </div>
        </div>
      )}

      {notice && (
        <button className="notice" onClick={() => setNotice(null)}>
          {notice}
        </button>
      )}

      <footer className={`player${current ? ' on' : ''}`}>
        <div className="player-track">
          <div
            className="mini-cover"
            style={{ backgroundImage: playerTrack?.cover ? `url(${secureUrl(playerTrack.cover, 160)})` : undefined }}
          >
            {!playerTrack?.cover && <Icon name="music" size={18} />}
          </div>
          <div className="meta">
            <div className="meta-title">{playerTrack?.name ?? '未在播放'}</div>
            <div className="meta-artist">{playerTrack?.artists ?? '选择一首歌开始'}</div>
          </div>
          <button
            className={`tool-button favorite${favoriteActive ? ' active' : ''}`}
            onClick={toggleFavorite}
            disabled={!current}
            title={favoriteActive ? '取消收藏' : '收藏'}
          >
            <Icon name="heart" size={16} filled={favoriteActive} />
          </button>
        </div>

        <div className="transport">
          <div className="transport-buttons">
            <button
              className={`tool-button${shuffle ? ' active' : ''}`}
              onClick={() => setShuffle((value) => !value)}
              title="随机播放"
            >
              <Icon name="shuffle" size={15} />
            </button>
            <button className="tool-button step" onClick={playPrevious} disabled={!current} title="上一首">
              <Icon name="prev" size={18} />
            </button>
            <button
              className="play"
              onClick={toggle}
              aria-label={playing ? '暂停' : '播放'}
              disabled={!playerTrack}
            >
              {loadingTrack === playerTrack?.id ? (
                <span className="play-spinner" />
              ) : (
                <Icon name={playing ? 'pause' : 'play'} size={18} />
              )}
            </button>
            <button className="tool-button step" onClick={() => playNext(true)} disabled={queue.length === 0} title="下一首">
              <Icon name="next" size={18} />
            </button>
            <button
              className={`tool-button${repeat !== 'off' ? ' active' : ''}`}
              onClick={() => setRepeat((value) => (value === 'all' ? 'one' : value === 'one' ? 'off' : 'all'))}
              title={repeat === 'one' ? '单曲循环' : repeat === 'all' ? '列表循环' : '不循环'}
            >
              <Icon name={repeat === 'one' ? 'repeatOne' : 'repeat'} size={15} />
            </button>
          </div>
          <div className="timeline">
            <span>{fmt(time)}</span>
            <input
              className="progress"
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(time, duration || 1)}
              onChange={(event) => {
                const value = Number(event.target.value)
                engine.seek(value)
                setTime(value)
              }}
              disabled={!current}
              aria-label="播放进度"
            />
            <span>{fmt(duration)}</span>
          </div>
        </div>

        <div className="player-tools">
          <button className="tool-button" onClick={() => setMuted((value) => !value)} title={muted ? '取消静音' : '静音'}>
            <Icon name={muted ? 'mute' : 'volume'} size={16} />
          </button>
          <input
            className="volume"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(event) => {
              const value = Number(event.target.value)
              setVolume(value)
              if (value > 0) setMuted(false)
            }}
            aria-label="音量"
          />
          <button
            className={`tool-button${panel === 'queue' ? ' active' : ''}`}
            onClick={() => openPanel('queue')}
            title="播放队列"
          >
            <Icon name="queue" size={17} />
          </button>
          <button
            className="tool-button desktop-only"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen()
              else void document.documentElement.requestFullscreen().catch(() => undefined)
            }}
            title="全屏"
          >
            <Icon name="expand" size={16} />
          </button>
        </div>
      </footer>

      {loginOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => event.target === event.currentTarget && setLoginOpen(false)}
        >
          <section className="login-modal" role="dialog" aria-modal="true" aria-label="网易云扫码登录">
            <div className="login-head">
              <div>
                <span className="panel-kicker">NETEASE CLOUD MUSIC</span>
                <h2>扫码登录</h2>
              </div>
              <button className="icon-button" onClick={() => setLoginOpen(false)} title="关闭">
                <Icon name="close" />
              </button>
            </div>
            <div className={`qr-frame stage-${qr.stage}`}>
              {qr.image ? <img src={qr.image} alt="网易云音乐登录二维码" /> : <span className="qr-loader" />}
              {qr.stage === 'success' && (
                <span className="qr-overlay success">
                  <span>✓</span>
                </span>
              )}
              {qr.stage === 'scanned' && (
                <span className="qr-overlay scanned">
                  <span>
                    <Icon name="login" size={24} />
                    <strong>已扫码</strong>
                    <small>请在手机上确认登录</small>
                  </span>
                </span>
              )}
              {qr.stage === 'expired' && (
                <span className="qr-overlay">
                  <button onClick={() => void beginLogin()}>重新生成</button>
                </span>
              )}
            </div>
            <p className={`login-message ${qr.stage}`}>{qr.message}</p>
            <p className="login-note">登录态按浏览器会话隔离保存，不会与其他访客共享。</p>
          </section>
        </div>
      )}
    </div>
  )
}
