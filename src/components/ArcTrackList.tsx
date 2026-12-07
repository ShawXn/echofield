import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import type { Album } from '../data/albums'
import { Icon } from './Icon'

type ArcTrackListProps = {
  album: Album
  activeTrackId?: number
  onPlayTrack: (album: Album, trackIndex: number) => void
}

type DragState = {
  active: boolean
  lastY: number
  moved: number
  captured: boolean
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remaining = Math.floor(seconds % 60)
  return `${minutes}:${String(remaining).padStart(2, '0')}`
}

export function ArcTrackList({ album, activeTrackId, onPlayTrack }: ArcTrackListProps) {
  const tracks = useMemo(() => album.tracks.slice(0, 80), [album.tracks])
  const initialIndex = Math.max(
    0,
    tracks.findIndex((track) => track.id === activeTrackId),
  )
  const [activeIndex, setActiveIndex] = useState(initialIndex)
  const listRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState>({ active: false, lastY: 0, moved: 0, captured: false })
  const wheelDeltaRef = useRef(0)
  const wheelIdleRef = useRef(0)

  useEffect(() => {
    const index = tracks.findIndex((track) => track.id === activeTrackId)
    if (index >= 0) setActiveIndex(index)
  }, [activeTrackId, tracks])

  useEffect(() => {
    setActiveIndex(0)
  }, [album.id])

  useEffect(() => () => window.clearTimeout(wheelIdleRef.current), [])

  const move = (direction: number) => {
    setActiveIndex((index) => Math.max(0, Math.min(tracks.length - 1, index + direction)))
  }

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (tracks.length < 2) return
    event.preventDefault()
    wheelDeltaRef.current += event.deltaY
    window.clearTimeout(wheelIdleRef.current)
    wheelIdleRef.current = window.setTimeout(() => {
      wheelDeltaRef.current = 0
    }, 140)

    if (Math.abs(wheelDeltaRef.current) < 34) return
    const direction = wheelDeltaRef.current > 0 ? 1 : -1
    wheelDeltaRef.current = 0
    move(direction)
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = { active: true, lastY: event.clientY, moved: 0, captured: false }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    const delta = event.clientY - dragRef.current.lastY
    dragRef.current.moved += Math.abs(delta)
    if (Math.abs(delta) < 28) return
    if (!dragRef.current.captured) {
      event.currentTarget.setPointerCapture(event.pointerId)
      dragRef.current.captured = true
    }
    move(delta < 0 ? 1 : -1)
    dragRef.current.lastY = event.clientY
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return
    dragRef.current.active = false
    if (dragRef.current.captured && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    dragRef.current.captured = false
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      move(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      onPlayTrack(album, activeIndex)
    }
  }

  if (tracks.length === 0) {
    return <div className="arc-track-empty">这个专辑暂时没有可播放曲目</div>
  }

  return (
    <div className="arc-track-shell">
      <div
        ref={listRef}
        className="arc-track-list"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragRef.current.active = false
          dragRef.current.captured = false
        }}
        onKeyDown={onKeyDown}
        role="listbox"
        tabIndex={0}
        aria-label={`${album.title} 曲目`}
      >
        {tracks.map((track, index) => {
          const offset = index - activeIndex
          const distance = Math.abs(offset)
          if (distance > 4) return null
          const active = index === activeIndex
          return (
            <button
              key={track.id}
              className={`arc-track-item${active ? ' active' : ''}`}
              style={
                {
                  '--arc-offset': offset,
                  '--arc-distance': distance,
                  '--arc-x': `${distance * distance * 9}px`,
                  '--arc-y': `${offset * 76}px`,
                  '--arc-scale': `${Math.max(0.7, 1 - distance * 0.075)}`,
                  '--arc-opacity': `${Math.max(0.12, 1 - distance * 0.22)}`,
                } as CSSProperties
              }
              onClick={() => {
                if (dragRef.current.moved > 6) {
                  dragRef.current.moved = 0
                  return
                }
                setActiveIndex(index)
                onPlayTrack(album, index)
              }}
              role="option"
              aria-selected={active}
            >
              <span className="arc-track-indicator">
                {active && <Icon name="chevronLeft" size={15} />}
              </span>
              <span className="arc-track-title">{track.title}</span>
              <span className="arc-track-subtitle">
                {active ? `${album.artist} · ${formatDuration(track.duration)}` : ''}
              </span>
            </button>
          )
        })}
      </div>

      <div className="arc-track-controls">
        <button onClick={() => move(-1)} disabled={activeIndex === 0} aria-label="上一首">
          <Icon name="chevronLeft" size={15} />
        </button>
        <span>
          {String(activeIndex + 1).padStart(2, '0')} / {String(tracks.length).padStart(2, '0')}
        </span>
        <button onClick={() => move(1)} disabled={activeIndex === tracks.length - 1} aria-label="下一首">
          <Icon name="chevronLeft" size={15} className="arrow-flip" />
        </button>
      </div>
    </div>
  )
}
