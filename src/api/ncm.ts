/**
 * 网易云 API 客户端。
 * 所有请求走 /api 前缀（Vite 代理到本地 3000），因此是同源请求：
 * 没有 CORS 问题，登录 cookie 也会自动带上。
 */

const BASE = '/api'
const REQUEST_TIMEOUT_MS = 15_000

type Params = Record<string, string | number | boolean | undefined | null>

async function request<T = any>(path: string, params: Params = {}): Promise<T> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    qs.set(k, String(v))
  }
  const url = `${BASE}${path}${qs.toString() ? `?${qs}` : ''}`
  let res: Response
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    res = await fetch(url, { credentials: 'include', signal: controller.signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('网易云接口请求超时，请稍后重试')
    }
    throw new Error('网易云接口未连接，请先运行 pnpm api')
  } finally {
    window.clearTimeout(timeout)
  }
  if (!res.ok) throw new Error(`网易云接口返回 HTTP ${res.status}`)
  return (await res.json()) as T
}

export type Track = {
  id: number
  name: string
  artists: string
  album: string
  albumId: number
  cover: string
  duration: number
  mvId?: number
  audio?: string
}

export type Playlist = {
  id: number
  name: string
  cover: string
  trackCount: number
  creator?: string
  description?: string
  updateTime?: number
  userId?: number
}

export type Account = {
  id: number
  nickname: string
  avatar: string
  vipType: number
}

export type SearchArtist = {
  id: number
  name: string
  cover: string
  albumSize: number
}

export type SearchAlbum = {
  id: number
  name: string
  artists: string
  cover: string
  publishTime: number
}

/** /search 返回旧字段（artists/album），/cloudsearch 与 /song/detail 返回新字段（ar/al），统一成一种形状 */
function normalizeTrack(raw: any): Track {
  const artists = raw?.artists ?? raw?.ar ?? []
  const album = raw?.album ?? raw?.al ?? {}
  return {
    id: Number(raw?.id ?? 0),
    name: String(raw?.name ?? '未知曲目'),
    artists: artists.map((a: any) => a?.name).filter(Boolean).join(' / ') || '未知艺术家',
    album: String(album?.name ?? ''),
    albumId: Number(album?.id ?? 0),
    cover: String(album?.picUrl ?? raw?.picUrl ?? ''),
    duration: Number(raw?.duration ?? raw?.dt ?? 0),
    mvId: Number(raw?.mv ?? raw?.mvid ?? raw?.videoId ?? 0) || undefined,
  }
}

function normalizePlaylist(raw: any): Playlist {
  return {
    id: Number(raw?.id ?? 0),
    name: String(raw?.name ?? '未命名歌单'),
    cover: String(raw?.coverImgUrl ?? raw?.picUrl ?? ''),
    trackCount: Number(raw?.trackCount ?? raw?.tracks?.length ?? 0),
    creator: String(raw?.creator?.nickname ?? raw?.creator?.userName ?? '网易云音乐'),
    description: String(raw?.description ?? ''),
    updateTime: Number(raw?.updateTime ?? Date.now()),
    userId: Number(raw?.userId ?? raw?.creator?.userId ?? 0),
  }
}

function dedupeTracks(tracks: Track[], strict = false): Track[] {
  const seen = new Set<string>()
  return tracks.filter((track) => {
    if (track.id <= 0) return false
    const key = strict
      ? `${track.name.toLowerCase()}|${track.artists.toLowerCase()}|${Math.round(track.duration / 1000)}`
      : String(track.id)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export async function searchTracks(keywords: string, limit = 24): Promise<Track[]> {
  const data = await request('/cloudsearch', { keywords, type: 1, limit })
  const list = data?.result?.songs ?? []
  return dedupeTracks(list.map(normalizeTrack), true)
}

export async function searchArtists(keywords: string, limit = 20): Promise<SearchArtist[]> {
  const data = await request('/cloudsearch', { keywords, type: 100, limit })
  const list = data?.result?.artists ?? []
  return list
    .map((artist: any) => ({
      id: Number(artist?.id ?? 0),
      name: String(artist?.name ?? '未知歌手'),
      cover: String(artist?.picUrl ?? artist?.img1v1Url ?? ''),
      albumSize: Number(artist?.albumSize ?? 0),
    }))
    .filter((artist: SearchArtist) => artist.id > 0)
}

export async function searchAlbums(keywords: string, limit = 20): Promise<SearchAlbum[]> {
  const data = await request('/cloudsearch', { keywords, type: 10, limit })
  const list = data?.result?.albums ?? []
  return list
    .map((album: any) => {
      const artists = album?.artists ?? album?.ar ?? []
      return {
        id: Number(album?.id ?? 0),
        name: String(album?.name ?? '未知专辑'),
        artists:
          artists.map((artist: any) => artist?.name).filter(Boolean).join(' / ') || '未知歌手',
        cover: String(album?.picUrl ?? ''),
        publishTime: Number(album?.publishTime ?? 0),
      }
    })
    .filter((album: SearchAlbum) => album.id > 0)
}

export async function getTrackDetail(id: number): Promise<Track | null> {
  const data = await request('/song/detail', { ids: id })
  const raw = data?.songs?.[0]
  return raw ? normalizeTrack(raw) : null
}

export async function getPersonalizedNewSongs(limit = 16): Promise<Track[]> {
  const data = await request('/personalized/newsong', { limit })
  const list = Array.isArray(data?.result) ? data.result : []
  return dedupeTracks(list.map((item: any) => normalizeTrack(item?.song ?? item)), true)
}

export type StreamInfo = {
  url: string
  /** 试听片段的结束秒数；null 表示是完整歌曲 */
  trialEnd: number | null
  /** 直链有效期（秒），过期需要重新获取 */
  expi: number
}

/**
 * 取音频直链。
 * 两个必须处理的现实：
 *  1. URL 是临时签名（expi 通常 1200 秒），过期会 403，播放失败要重新取。
 *  2. VIP / 付费歌曲在没有会员登录态时只返回 45 秒试听片段
 *     （freeTrialInfo.end = 45），必须让用户知道听到的是片段，而不是 bug。
 */
export async function getStream(
  id: number,
  level: 'standard' | 'higher' | 'exhigh' | 'lossless' = 'exhigh',
): Promise<StreamInfo | null> {
  const data = await request('/song/url/v1', { id, level })
  const item = data?.data?.[0]
  const url = item?.url
  if (typeof url !== 'string' || url.length === 0) return null
  const trialEnd = typeof item?.freeTrialInfo?.end === 'number' ? item.freeTrialInfo.end : null
  return {
    url,
    trialEnd,
    expi: Number(item?.expi ?? 1200),
  }
}

export type LyricPayload = {
  lrc: string
  yrc: string
}

export async function getLyric(id: number): Promise<LyricPayload> {
  const data = await request('/lyric/new', { id }).catch(() => null)
  const lrc = String(data?.lrc?.lyric ?? '')
  const yrc = String(data?.yrc?.lyric ?? '')
  if (lrc || yrc) return { lrc, yrc }

  const fallback = await request('/lyric', { id })
  return {
    lrc: String(fallback?.lrc?.lyric ?? ''),
    yrc: '',
  }
}

export async function getMvUrl(id: number): Promise<string | null> {
  const data = await request('/mv/url', { id, r: 1080 })
  const url = data?.data?.url ?? data?.url
  return typeof url === 'string' && url.length > 0 ? secureMediaUrl(url) : null
}

export async function getAccount(): Promise<Account | null> {
  const data = await request('/user/account', { timestamp: Date.now() })
  const profile = data?.profile ?? data?.data?.profile
  const account = data?.account ?? data?.data?.account
  if (!profile || !account) return null
  return {
    id: Number(profile.userId ?? account.id ?? 0),
    nickname: String(profile.nickname ?? account.userName ?? '网易云用户'),
    avatar: String(profile.avatarUrl ?? ''),
    vipType: Number(profile.vipType ?? account.vipType ?? 0),
  }
}

export async function getUserPlaylists(uid: number, limit = 50): Promise<Playlist[]> {
  const data = await request('/user/playlist', { uid, limit, timestamp: Date.now() })
  const list = Array.isArray(data?.playlist) ? data.playlist : []
  return list.map(normalizePlaylist).filter((playlist: Playlist) => playlist.id > 0)
}

export async function getPlaylistTracks(id: number, limit = 300, offset = 0): Promise<Track[]> {
  const data = await request('/playlist/track/all', { id, limit, offset, timestamp: Date.now() })
  const tracks = data?.songs ?? data?.playlist?.tracks ?? []
  return dedupeTracks(tracks.map(normalizeTrack))
}

export async function getDailyRecommendations(): Promise<Track[]> {
  const data = await request('/recommend/songs', { timestamp: Date.now() })
  const list = data?.data?.dailySongs ?? data?.recommend ?? []
  return dedupeTracks((Array.isArray(list) ? list : []).map(normalizeTrack), true)
}

export async function getQrKey(): Promise<string> {
  const data = await request('/login/qr/key', { timestamp: Date.now() })
  return String(data?.data?.unikey ?? '')
}

export async function createQr(key: string): Promise<{ img: string; url: string }> {
  const data = await request('/login/qr/create', { key, qrimg: true, timestamp: Date.now() })
  return {
    img: String(data?.data?.qrimg ?? ''),
    url: String(data?.data?.qrurl ?? ''),
  }
}

export async function checkQr(key: string): Promise<{ code: number; cookie?: string; message?: string }> {
  const data = await request('/login/qr/check', { key, timestamp: Date.now() })
  return { code: Number(data?.code ?? 0), cookie: data?.cookie, message: data?.message }
}

export async function logout(): Promise<void> {
  await request('/logout', { timestamp: Date.now() })
}

/** 图片地址统一升级到 https，避免部署到 https 后混合内容被拦 */
export function secureUrl(url: string, size = 300): string {
  if (!url) return ''
  const https = url.replace(/^http:\/\//, 'https://')
  const join = https.includes('?') ? '&' : '?'
  return `${https}${join}param=${size}y${size}`
}

export function secureMediaUrl(url: string): string {
  return url ? url.replace(/^http:\/\//, 'https://') : ''
}
