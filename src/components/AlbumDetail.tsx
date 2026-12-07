import { useEffect, useRef, type CSSProperties } from 'react'
import gsap from 'gsap'
import type { Album } from '../data/albums'
import { Icon } from './Icon'
import { ArcTrackList } from './ArcTrackList'

type AlbumDetailProps = {
  album: Album
  loading?: boolean
  currentTrackId?: number
  onBack: () => void
  onPlayTrack: (album: Album, trackIndex: number) => void
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remaining = Math.floor(seconds % 60)
  return `${minutes}:${String(remaining).padStart(2, '0')}`
}

function formatTotalDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remaining = Math.floor(seconds % 60)
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`
    : `${minutes}:${String(remaining).padStart(2, '0')}`
}

export function AlbumDetail({ album, loading = false, currentTrackId, onBack, onPlayTrack }: AlbumDetailProps) {
  const rootRef = useRef<HTMLElement | null>(null)
  const totalSeconds = album.tracks.reduce((sum, track) => sum + track.duration, 0)
  const durationIsComplete = !album.trackCount || album.tracks.length >= album.trackCount

  useEffect(() => {
    if (!rootRef.current) return
    const context = gsap.context(() => {
      gsap.fromTo(
        '.album-detail-art',
        { opacity: 0, x: -24, rotateY: 8 },
        { opacity: 1, x: 0, rotateY: 0, duration: 0.85, ease: 'power3.out' },
      )
      gsap.fromTo(
        '.album-detail-intro',
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.72, delay: 0.12, ease: 'power3.out' },
      )
    }, rootRef)
    return () => context.revert()
  }, [album.id])

  useEffect(() => {
    if (!rootRef.current || loading || album.tracks.length === 0) return
    const context = gsap.context(() => {
      gsap.fromTo(
        '.arc-track-shell',
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.55, ease: 'power3.out' },
      )
    }, rootRef)
    return () => context.revert()
  }, [album.id, album.tracks.length, loading])

  const handleBack = () => {
    if (!rootRef.current) {
      onBack()
      return
    }
    gsap.to(rootRef.current, {
      opacity: 0,
      x: -18,
      duration: 0.28,
      ease: 'power2.in',
      onComplete: onBack,
    })
  }

  return (
    <section
      ref={rootRef}
      className="album-detail-page"
      style={
        {
          '--album-a': album.palette[0],
          '--album-b': album.palette[1],
        } as CSSProperties
      }
    >
      <div className="album-detail-glow" />
      <header className="album-detail-toolbar">
        <button className="album-back-button" onClick={handleBack}>
          <Icon name="chevronLeft" size={17} />
          返回专辑
        </button>
        <span>
          {album.year} · {album.genre}
        </span>
      </header>

      <div className="album-detail-layout">
        <div className="album-detail-art-column">
          <div className="album-detail-art">
            <div className="album-detail-spine" />
            <img src={album.cover} alt={`${album.title} 专辑封面`} />
          </div>
          <div className="album-detail-art-meta">
            <span>NETEASE ALBUM</span>
            <span>COVER FROM NETEASE CLOUD MUSIC</span>
          </div>
        </div>

        <div className="album-detail-content">
          <div className="album-detail-track-pane">
            {loading ? (
              <div className="arc-track-loading" aria-label="正在加载曲目">
                {Array.from({ length: 5 }).map((_, index) => (
                  <span key={index} />
                ))}
              </div>
            ) : (
              <ArcTrackList album={album} activeTrackId={currentTrackId} onPlayTrack={onPlayTrack} />
            )}
          </div>

          <div className="album-detail-intro">
            <span className="album-page-kicker">ALBUM</span>
            <h1>{album.title}</h1>
            <p className="album-detail-artist">{album.artist}</p>
            <p className="album-detail-description">{album.description}</p>
            <div className="album-detail-facts">
              <span>{album.trackCount ?? album.tracks.length} 首歌曲</span>
              <span>{loading ? '载入中' : durationIsComplete ? formatTotalDuration(totalSeconds) : '—'}</span>
              <span>{new Date(album.releaseDate).getFullYear()}</span>
            </div>
            <button
              className="album-play-all"
              onClick={() => onPlayTrack(album, 0)}
              disabled={loading || album.tracks.length === 0}
            >
              <Icon name="play" size={14} />
              播放专辑
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
