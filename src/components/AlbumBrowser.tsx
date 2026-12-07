import { useEffect, useRef, type CSSProperties } from 'react'
import gsap from 'gsap'
import type { Album } from '../data/albums'
import { AlbumCarousel3D, type AlbumCarouselHandle } from './AlbumCarousel3D'
import { Icon } from './Icon'

type AlbumBrowserProps = {
  albums: Album[]
  activeIndex: number
  initialIndex: number
  playlists: Array<{ id: number; name: string }>
  selectedPlaylistId?: number
  syncing: boolean
  onPlaylistChange: (playlistId: number) => void
  onSync: () => void
  onActiveChange: (index: number) => void
  onOpen: (index: number) => void
  onSideOpen: (index: number, direction: number) => void
}

export function AlbumBrowser({
  albums,
  activeIndex,
  initialIndex,
  playlists,
  selectedPlaylistId,
  syncing,
  onPlaylistChange,
  onSync,
  onActiveChange,
  onOpen,
  onSideOpen,
}: AlbumBrowserProps) {
  const rootRef = useRef<HTMLElement | null>(null)
  const carouselRef = useRef<AlbumCarouselHandle | null>(null)
  const activeAlbum = albums[activeIndex] ?? albums[0]

  useEffect(() => {
    if (!rootRef.current) return
    const context = gsap.context(() => {
      gsap.fromTo(
        '.album-browser-header > *',
        { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.07, ease: 'power3.out' },
      )
      gsap.fromTo(
        '.album-selection-panel',
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 0.8, delay: 0.18, ease: 'power3.out' },
      )
    }, rootRef)
    return () => context.revert()
  }, [])

  useEffect(() => {
    if (!rootRef.current) return
    const context = gsap.context(() => {
      gsap.fromTo(
        '.album-meta-copy > *',
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.38, stagger: 0.045, ease: 'power2.out', overwrite: true },
      )
    }, rootRef)
    return () => context.revert()
  }, [activeIndex])

  return (
    <section
      ref={rootRef}
      className="album-browser-page"
      style={
        {
          '--album-a': activeAlbum.palette[0],
          '--album-b': activeAlbum.palette[1],
        } as CSSProperties
      }
    >
      <div className="album-ambient-wash" />

      <header className="album-browser-header">
        <span className="album-page-kicker">YOUR NETEASE PLAYLISTS</span>
        <div className="album-heading-row">
          <h1>我的歌单</h1>
          <div className="album-heading-tools">
            <button
              className="album-sync-button"
              onClick={onSync}
              disabled={syncing}
              title="同步网易云歌单"
              aria-label="同步网易云歌单"
            >
              {syncing ? <span className="mini-spinner" /> : <Icon name="refresh" size={14} />}
            </button>
            <select
              value={selectedPlaylistId}
              onChange={(event) => onPlaylistChange(Number(event.target.value))}
              aria-label="切换个人歌单"
            >
              {playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name}
                </option>
              ))}
            </select>
            <span>
              {String(activeIndex + 1).padStart(2, '0')} / {String(albums.length).padStart(2, '0')}
            </span>
          </div>
        </div>
      </header>

      <div className="album-carousel-shell">
        <button
          className="album-arrow album-arrow-left"
          onClick={() => carouselRef.current?.step(-1)}
          aria-label="上一张专辑"
          disabled={activeIndex <= 0}
        >
          <Icon name="chevronLeft" size={20} />
        </button>

        <AlbumCarousel3D
          ref={carouselRef}
          albums={albums}
          initialIndex={initialIndex}
          onActiveChange={onActiveChange}
          onOpen={onOpen}
          onSideOpen={onSideOpen}
        />

        <button
          className="album-arrow album-arrow-right"
          onClick={() => carouselRef.current?.step(1)}
          aria-label="下一张专辑"
          disabled={activeIndex >= albums.length - 1}
        >
          <Icon name="chevronLeft" size={20} className="arrow-flip" />
        </button>
      </div>

      <footer className="album-selection-panel">
        <div className="album-meta-copy">
          <h2>{activeAlbum.title}</h2>
          <p>
            {activeAlbum.artist} <span>·</span> {activeAlbum.year} <span>·</span> {activeAlbum.genre}
          </p>
        </div>
        <button className="album-open-button" onClick={() => onOpen(activeIndex)}>
          打开专辑
          <span>↗</span>
        </button>
      </footer>
    </section>
  )
}
