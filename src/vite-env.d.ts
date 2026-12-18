/// <reference types="vite/client" />

type NativeTrack = {
  id: number
  name: string
  artists: string
  album: string
  albumId?: number
  cover: string
  duration: number
  mvId?: number
  audio?: string
}

type NativePlaylistItem = {
  position: number
  reason: string
  id: number
  name: string
  artists: string
  album: string
  cover: string
  duration: number
}

type NativePlaylist = {
  id: string
  name: string
  query: string
  scene: string
  kind: string
  created_at: number
  updated_at: number
  track_count?: number
  confidence?: number
  model?: string
  feedback?: 'helpful' | 'not_for_me' | ''
  feedback_at?: number | null
  items?: NativePlaylistItem[]
}

interface Window {
  echofieldNative?: {
    getInfo: () => Promise<{
      isDesktop: boolean
      version: string
      platform: string
      databasePath: string
    }>
    database: {
      listPlaylists: () => Promise<NativePlaylist[]>
      getPlaylist: (id: string) => Promise<NativePlaylist | null>
      updatePlaylist: (
        id: string,
        payload: {
          name: string
          items: Array<{ trackId: number; reason: string }>
        },
      ) => Promise<NativePlaylist>
      deletePlaylist: (id: string) => Promise<boolean>
      saveCuration: (payload: {
        id?: string
        name: string
        query: string
        scene: string
        model: string
        confidence: number
        items: Array<{ track: NativeTrack; reason: string }>
      }) => Promise<NativePlaylist>
      recordCurationFeedback: (
        id: string,
        feedback: 'helpful' | 'not_for_me',
      ) => Promise<NativePlaylist>
      setFavorite: (track: NativeTrack, favorite: boolean) => Promise<boolean>
      listFavorites: () => Promise<NativeTrack[]>
      cacheTracks: (tracks: NativeTrack[]) => Promise<number>
      listCachedTracks: (limit?: number) => Promise<NativeTrack[]>
      recordListening: (session: {
        track: NativeTrack
        startedAt: number
        endedAt: number
        playedSeconds: number
        context?: string
      }) => Promise<boolean>
      getStats: () => Promise<{
        unique_tracks: number
        sessions: number
        seconds: number
        topTracks: Array<NativeTrack & { plays: number; seconds: number }>
        feedback: {
          helpful: number
          not_for_me: number
        }
      }>
      getSetting: (key: string) => Promise<string | null>
      setSetting: (key: string, value: string) => Promise<boolean>
      exportDatabase: () => Promise<string | null>
    }
    ai: {
      getConfig: () => Promise<{
        configured: boolean
        provider: 'deepseek' | 'local'
        model: 'deepseek-chat' | 'deepseek-reasoner'
        keyHint: string
        source: 'environment' | 'secure-storage' | 'none'
      }>
      setDeepSeek: (payload: {
        key: string
        model: 'deepseek-chat' | 'deepseek-reasoner'
      }) => Promise<{
        configured: boolean
        provider: 'deepseek' | 'local'
        model: 'deepseek-chat' | 'deepseek-reasoner'
        keyHint: string
        source: 'environment' | 'secure-storage' | 'none'
      }>
      clearDeepSeek: () => Promise<{
        configured: boolean
        provider: 'deepseek' | 'local'
        model: 'deepseek-chat' | 'deepseek-reasoner'
        keyHint: string
        source: 'environment' | 'secure-storage' | 'none'
      }>
      curate: (payload: {
        query: string
        candidates: Array<{
          track: NativeTrack
          lyricExcerpt?: string
          context?: string
        }>
      }) => Promise<{
        scene: string
        sceneLabel: string
        confidence: number
        model: string
        title: string
        summary?: string
        provider: 'deepseek' | 'local' | 'local-fallback'
        warning?: string
        items: Array<{ track: NativeTrack; score: number; reason: string }>
        rawJson: string
      }>
    }
    notify: (title: string, body: string) => Promise<boolean>
    exportPlaylist: (playlist: NativePlaylist) => Promise<string | null>
    openDataFolder: () => Promise<boolean>
  }
}
