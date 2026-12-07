export type AlbumTrack = {
  id: number
  title: string
  duration: number
  mvId?: number
  audio?: string
}

export type Album = {
  id: string
  albumId?: number
  title: string
  artist: string
  year: number
  genre: string
  releaseDate: string
  description: string
  cover: string
  palette: [string, string]
  trackCount?: number
  tracks: AlbumTrack[]
}
