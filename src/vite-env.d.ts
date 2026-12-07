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
      setFavorite: (track: NativeTrack, favorite: boolean) => Promise<boolean>
      listFavorites: () => Promise<NativeTrack[]>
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
      }>
      getSetting: (key: string) => Promise<string | null>
      setSetting: (key: string, value: string) => Promise<boolean>
      exportDatabase: () => Promise<string | null>
    }
    ai: {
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
        items: Array<{ track: NativeTrack; score: number; reason: string }>
      }>
    }
    notify: (title: string, body: string) => Promise<boolean>
    exportPlaylist: (playlist: NativePlaylist) => Promise<string | null>
    openDataFolder: () => Promise<boolean>
  }
}
