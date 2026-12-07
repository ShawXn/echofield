import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import gsap from 'gsap'
import { secureUrl, type Track } from '../api/ncm'
import { Icon } from './Icon'

type DiscoverPageProps = {
  tracks: Track[]
  loading: boolean
  online: boolean | null
  onPlay: (track: Track, queue: Track[]) => void
  onRefresh: () => void
}

type DragState = {
  active: boolean
  startX: number
  startValue: number
  moved: number
}

export function DiscoverPage({ tracks, loading, online, onPlay, onRefresh }: DiscoverPageProps) {
  const [position, setPosition] = useState(0)
  const motion = useRef({ value: 0 })
  const dragRef = useRef<DragState>({ active: false, startX: 0, startValue: 0, moved: 0 })
  const wheelLockRef = useRef(0)
  const activeIndex = Math.max(0, Math.min(tracks.length - 1, Math.round(position)))

  const animateTo = useCallback(
    (next: number) => {
      const target = Math.max(0, Math.min(Math.max(0, tracks.length - 1), next))
      gsap.killTweensOf(motion.current)
      gsap.to(motion.current, {
        value: target,
        duration: 0.58,
        ease: 'power3.out',
        onUpdate: () => setPosition(motion.current.value),
      })
    },
    [tracks.length],
  )

  useEffect(() => {
    if (tracks.length === 0) {
      motion.current.value = 0
      setPosition(0)
      return
    }
    motion.current.value = Math.min(motion.current.value, tracks.length - 1)
    setPosition(motion.current.value)
  }, [tracks.length])

  useEffect(() => () => gsap.killTweensOf(motion.current), [])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    gsap.killTweensOf(motion.current)
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startValue: motion.current.value,
      moved: 0,
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active) return
    const delta = event.clientX - drag.startX
    drag.moved = Math.max(drag.moved, Math.abs(delta))
    if (drag.moved > 8 && !event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const next = Math.max(0, Math.min(tracks.length - 1, drag.startValue - delta / 190))
    motion.current.value = next
    setPosition(next)
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active) return
    drag.active = false
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    animateTo(Math.round(motion.current.value))
  }

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (tracks.length < 2) return
    event.preventDefault()
    const now = performance.now()
    if (now - wheelLockRef.current < 150) return
    wheelLockRef.current = now
    animateTo(Math.round(motion.current.value) + (event.deltaY > 0 ? 1 : -1))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      animateTo(activeIndex + 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      animateTo(activeIndex - 1)
    } else if (event.key === 'Enter' && tracks[activeIndex]) {
      event.preventDefault()
      onPlay(tracks[activeIndex], tracks)
    }
  }

  return (
    <section className="discover-page">
      <header className="discover-header">
        <div>
          <span className="album-page-kicker">CURATED FOR YOU</span>
          <h1>发现音乐</h1>
          <p>从你的网易云推荐中，沿着封面墙挑选下一首。</p>
        </div>
        <button className="discover-refresh" onClick={onRefresh} disabled={loading}>
          <Icon name="refresh" size={15} />
          换一批
        </button>
      </header>

      {loading ? (
        <div className="discover-loading" aria-label="正在加载发现页">
          <span />
          <span />
          <span />
        </div>
      ) : online === false ? (
        <div className="discover-empty">
          <Icon name="music" size={28} />
          <h2>网易云接口未连接</h2>
          <p>启动本地 API 后刷新推荐。</p>
        </div>
      ) : tracks.length === 0 ? (
        <div className="discover-empty">
          <Icon name="music" size={28} />
          <h2>今天还没有推荐歌曲</h2>
          <p>稍后再来，或重新载入发现页。</p>
        </div>
      ) : (
        <>
          <div
            className="concave-carousel"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
            onKeyDown={onKeyDown}
            tabIndex={0}
            role="listbox"
            aria-label="凹面歌曲封面轮播"
          >
            <div className="concave-carousel-track">
              {tracks.map((track, index) => {
                const relative = index - position
                const distance = Math.abs(relative)
                if (distance > 4.8) return null
                const centered = distance < 0.5
                return (
                  <button
                    key={track.id}
                    className={`discover-card${centered ? ' centered' : ''}`}
                    style={
                      {
                        '--discover-x': `${relative * 64}%`,
                        '--discover-y': `${Math.min(distance, 4) * 18}px`,
                        '--discover-z': `${-Math.min(distance, 4) * 92}px`,
                        '--discover-rotate': `${relative * -18}deg`,
                        '--discover-scale': `${Math.max(0.56, 1 - distance * 0.115)}`,
                        '--discover-opacity': `${Math.max(0.18, 1 - distance * 0.2)}`,
                        '--discover-blur': `${Math.min(4, Math.max(0, distance * 1.1))}px`,
                        zIndex: 100 - Math.round(distance * 10),
                      } as CSSProperties
                    }
                    onClick={() => {
                      if (dragRef.current.moved > 8) {
                        dragRef.current.moved = 0
                        return
                      }
                      if (centered) onPlay(track, tracks)
                      else animateTo(index)
                    }}
                    role="option"
                    aria-selected={centered}
                  >
                    <span
                      className="discover-card-image"
                      style={{
                        backgroundImage: track.cover ? `url(${secureUrl(track.cover, 720)})` : undefined,
                      }}
                    >
                      {!track.cover && <Icon name="music" size={38} />}
                    </span>
                    <span className="discover-card-copy">
                      <strong>{track.name}</strong>
                      <small>{track.artists}</small>
                    </span>
                    <span className="discover-card-sheen" />
                  </button>
                )
              })}
            </div>
          </div>

          <footer className="discover-selection">
            <div className="discover-song-meta">
              <span>{String(activeIndex + 1).padStart(2, '0')} / {String(tracks.length).padStart(2, '0')}</span>
              <strong>{tracks[activeIndex]?.name}</strong>
              <small>
                {tracks[activeIndex]?.artists}
                {tracks[activeIndex]?.album ? ` · ${tracks[activeIndex].album}` : ''}
              </small>
            </div>
            <div className="discover-controls">
              <button onClick={() => animateTo(activeIndex - 1)} disabled={activeIndex <= 0} aria-label="上一首">
                <Icon name="chevronLeft" size={18} />
              </button>
              <button className="discover-play" onClick={() => tracks[activeIndex] && onPlay(tracks[activeIndex], tracks)}>
                <Icon name="play" size={15} />
                播放
              </button>
              <button
                onClick={() => animateTo(activeIndex + 1)}
                disabled={activeIndex >= tracks.length - 1}
                aria-label="下一首"
              >
                <Icon name="chevronLeft" size={18} className="arrow-flip" />
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  )
}
