import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type KeyboardEvent,
} from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import type { Album } from '../data/albums'

export type AlbumCarouselHandle = {
  goTo: (index: number) => void
  step: (direction: number) => void
}

type AlbumCarousel3DProps = {
  albums: Album[]
  initialIndex?: number
  onActiveChange: (index: number) => void
  onOpen: (index: number) => void
  onSideOpen: (index: number, direction: number) => void
}

type MotionState = {
  value: number
  target: number
}

type DragState = {
  active: boolean
  startX: number
  lastX: number
  moved: number
}

const CARD_WIDTH = 3.65
const CARD_HEIGHT = 3.65
const CARD_DEPTH = 0.3

const cardVertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const cardFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uFallback;
  uniform float uHasMap;
  uniform float uActive;
  uniform float uCrop;
  uniform float uTime;
  uniform float uScanProgress;

  varying vec2 vUv;

  void main() {
    float span = mix(1.0, 0.56, uCrop);
    vec2 imageUv = vec2(0.5 + (vUv.x - 0.5) * span, vUv.y);

    float scanProgress = clamp(uScanProgress, 0.0, 1.0);
    float scanX = mix(-0.18, 1.18, scanProgress);
    float scanLine = imageUv.x + (imageUv.y - 0.5) * 0.045 - scanX;
    float scanBand = exp(-(scanLine * scanLine) / 0.0045);
    float scanCore = exp(-(scanLine * scanLine) / 0.00032);
    float scanning = smoothstep(0.0, 0.035, scanProgress)
      * (1.0 - smoothstep(0.9, 1.0, scanProgress))
      * uActive;
    float dispersion = scanning * (0.002 + scanBand * 0.018);

    vec3 sampled;
    sampled.r = texture2D(uMap, imageUv + vec2(dispersion, 0.0)).r;
    sampled.g = texture2D(uMap, imageUv).g;
    sampled.b = texture2D(uMap, imageUv - vec2(dispersion, 0.0)).b;

    float luminance = dot(sampled, vec3(0.299, 0.587, 0.114));
    vec3 monochrome = mix(vec3(luminance), sampled * vec3(0.9, 0.97, 1.06), 0.08);
    float reveal = 1.0 - smoothstep(scanX - 0.035, scanX + 0.035, imageUv.x);
    reveal *= uActive;

    vec3 color = mix(monochrome, sampled, reveal);
    color *= mix(0.42, 1.0, uActive);

    float spectralWave = 0.5 + 0.5 * sin(imageUv.y * 42.0 + uTime * 8.0);
    vec3 spectralTint = mix(vec3(0.25, 0.79, 1.0), vec3(1.0, 0.3, 0.66), spectralWave);
    color += spectralTint * (scanBand * 0.16 + scanCore * 0.52) * scanning;
    color += vec3(1.0, 0.9, 0.68) * scanCore * 0.28 * scanning;

    float fallbackLuma = dot(uFallback, vec3(0.299, 0.587, 0.114));
    vec3 fallbackGray = vec3(fallbackLuma) * mix(0.42, 1.0, uActive);
    vec3 fallbackColor = mix(fallbackGray, uFallback * mix(0.42, 1.0, uActive), reveal);
    color = mix(fallbackColor, color, uHasMap);

    gl_FragColor = vec4(color, 1.0);
  }
`

export const AlbumCarousel3D = forwardRef<AlbumCarouselHandle, AlbumCarousel3DProps>(
  function AlbumCarousel3D(
    { albums, initialIndex = 0, onActiveChange, onOpen, onSideOpen },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const apiRef = useRef<AlbumCarouselHandle | null>(null)
    const initialIndexRef = useRef(initialIndex)
    const activeIndexRef = useRef(initialIndex)
    const onActiveChangeRef = useRef(onActiveChange)
    const onOpenRef = useRef(onOpen)
    const onSideOpenRef = useRef(onSideOpen)

    useEffect(() => {
      onActiveChangeRef.current = onActiveChange
      onOpenRef.current = onOpen
      onSideOpenRef.current = onSideOpen
    }, [onActiveChange, onOpen, onSideOpen])

    useImperativeHandle(
      ref,
      () => ({
        goTo(index: number) {
          apiRef.current?.goTo(index)
        },
        step(direction: number) {
          apiRef.current?.step(direction)
        },
      }),
      [],
    )

    useEffect(() => {
      const host = hostRef.current
      const canvas = canvasRef.current
      if (!host || !canvas) return

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80)
      camera.position.set(0, 0.65, 12.3)
      camera.lookAt(0, -0.05, 0)

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setClearColor(0x000000, 0)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.05

      scene.add(new THREE.HemisphereLight(0xeaf5ff, 0x382519, 2.2))
      const key = new THREE.DirectionalLight(0xfff2d6, 2.8)
      key.position.set(4, 8, 10)
      scene.add(key)
      const rim = new THREE.PointLight(0x8ed9e2, 14, 22, 2)
      rim.position.set(-8, 2, 5)
      scene.add(rim)

      const cards: THREE.Mesh<THREE.BoxGeometry, THREE.Material[]>[] = []
      const textures: THREE.Texture[] = []
      const textureReady = new Array<boolean>(albums.length).fill(false)
      const scanStarts = new Array<number>(albums.length).fill(-Infinity)
      const startedAt = performance.now()

      albums.forEach((album, index) => {
        const geometry = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH)
        const side = new THREE.MeshStandardMaterial({
          color: new THREE.Color(album.palette[0]).multiplyScalar(0.38),
          roughness: 0.4,
          metalness: 0.22,
        })
        const back = new THREE.MeshStandardMaterial({
          color: new THREE.Color(album.palette[0]).multiplyScalar(0.3),
          roughness: 0.7,
        })
        const front = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uFallback: { value: new THREE.Color(album.palette[0]) },
            uHasMap: { value: 0 },
            uActive: { value: 0 },
            uCrop: { value: 1 },
            uTime: { value: 0 },
            uScanProgress: { value: 0 },
          },
          vertexShader: cardVertexShader,
          fragmentShader: cardFragmentShader,
        })

        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.decoding = 'async'
        image.onload = () => {
          const textureCanvas = document.createElement('canvas')
          textureCanvas.width = 640
          textureCanvas.height = 640
          const context = textureCanvas.getContext('2d')
          if (!context) return
          context.drawImage(image, 0, 0, textureCanvas.width, textureCanvas.height)
          const texture = new THREE.CanvasTexture(textureCanvas)
          texture.colorSpace = THREE.SRGBColorSpace
          texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
          texture.needsUpdate = true
          textures.push(texture)
          front.uniforms.uMap.value = texture
          front.uniforms.uHasMap.value = 1
          textureReady[index] = true
          if (activeIndexRef.current === index && scanStarts[index] === -Infinity) {
            scanStarts[index] = (performance.now() - startedAt) / 1000 + 0.18
          }
        }
        image.onerror = () => {
          textureReady[index] = true
          if (activeIndexRef.current === index && scanStarts[index] === -Infinity) {
            scanStarts[index] = (performance.now() - startedAt) / 1000 + 0.18
          }
        }
        image.src = album.cover

        const materials: THREE.Material[] = [side, side, side, side, front, back]
        const card = new THREE.Mesh(geometry, materials)
        card.userData.albumIndex = cards.length
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(geometry),
          new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.13,
          }),
        )
        card.add(edges)
        cards.push(card)
        scene.add(card)
      })

      const motion: MotionState = {
        value: Math.max(0, Math.min(albums.length - 1, initialIndexRef.current)),
        target: Math.max(0, Math.min(albums.length - 1, initialIndexRef.current)),
      }
      let activeIndex = Math.round(motion.value)
      let frame = 0
      let wheelTimer = 0
      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()
      const drag: DragState = { active: false, startX: 0, lastX: 0, moved: 0 }

      const clampTarget = (value: number) => Math.max(0, Math.min(albums.length - 1, value))

      const snapToNearest = () => {
        gsap.to(motion, {
          target: clampTarget(Math.round(motion.value)),
          duration: 0.58,
          ease: 'power3.out',
          overwrite: true,
        })
      }

      const goTo = (index: number) => {
        gsap.to(motion, {
          target: clampTarget(index),
          duration: 0.7,
          ease: 'power3.out',
          overwrite: true,
        })
      }

      apiRef.current = {
        goTo,
        step(direction: number) {
          goTo(Math.round(motion.target) + direction)
        },
      }

      const resize = () => {
        const width = host.clientWidth
        const height = host.clientHeight
        renderer.setSize(width, height, false)
        camera.aspect = width / Math.max(1, height)
        camera.updateProjectionMatrix()
      }

      const onPointerDown = (event: PointerEvent) => {
        gsap.killTweensOf(motion)
        drag.active = true
        drag.startX = event.clientX
        drag.lastX = event.clientX
        drag.moved = 0
        canvas.setPointerCapture(event.pointerId)
      }

      const onPointerMove = (event: PointerEvent) => {
        if (!drag.active) return
        const delta = event.clientX - drag.lastX
        drag.lastX = event.clientX
        drag.moved = Math.max(drag.moved, Math.abs(event.clientX - drag.startX))
        motion.target = clampTarget(motion.target - delta / 190)
      }

      const pickAlbum = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect()
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hits = raycaster.intersectObjects(cards, false)
        const index = hits[0]?.object.userData.albumIndex
        return typeof index === 'number' ? index : null
      }

      const pickSideDirection = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect()
        const x = (event.clientX - rect.left) / Math.max(1, rect.width)
        const y = (event.clientY - rect.top) / Math.max(1, rect.height)
        if (y < 0.08 || y > 0.92) return 0
        if (x > 0.18 && x < 0.46) return -1
        if (x > 0.54 && x < 0.82) return 1
        return 0
      }

      const onPointerUp = (event: PointerEvent) => {
        if (!drag.active) return
        drag.active = false
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
        if (drag.moved < 5) {
          const index = pickAlbum(event)
          if (index !== null) {
            const direction = Math.sign(index - activeIndex)
            if (direction === 0) {
              onOpenRef.current(index)
            } else {
              const targetIndex = clampTarget(activeIndex + direction)
              goTo(targetIndex)
              onActiveChangeRef.current(targetIndex)
              onSideOpenRef.current(targetIndex, direction)
            }
          } else {
            const direction = pickSideDirection(event)
            const targetIndex = clampTarget(activeIndex + direction)
            if (direction !== 0 && targetIndex !== activeIndex) {
              goTo(targetIndex)
              onActiveChangeRef.current(targetIndex)
              onSideOpenRef.current(targetIndex, direction)
            }
          }
        } else {
          snapToNearest()
        }
      }

      const onWheel = (event: WheelEvent) => {
        event.preventDefault()
        gsap.killTweensOf(motion)
        motion.target = clampTarget(motion.target + event.deltaY / 500)
        window.clearTimeout(wheelTimer)
        wheelTimer = window.setTimeout(snapToNearest, 120)
      }

      canvas.addEventListener('pointerdown', onPointerDown)
      canvas.addEventListener('pointermove', onPointerMove)
      canvas.addEventListener('pointerup', onPointerUp)
      canvas.addEventListener('pointercancel', onPointerUp)
      canvas.addEventListener('wheel', onWheel, { passive: false })

      const resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(host)
      resize()

      gsap.fromTo(
        camera.position,
        { z: 16.5, y: 1.3 },
        { z: 12.3, y: 0.65, duration: 1.15, ease: 'power3.out' },
      )
      onActiveChangeRef.current(activeIndex)

      const render = () => {
        frame = requestAnimationFrame(render)
        const elapsed = (performance.now() - startedAt) / 1000
        motion.value += (motion.target - motion.value) * 0.115

        const rounded = Math.round(motion.value)
        if (rounded !== activeIndex) {
          activeIndex = rounded
          activeIndexRef.current = activeIndex
          scanStarts[activeIndex] = -Infinity
          onActiveChangeRef.current(activeIndex)
        }

        cards.forEach((card, index) => {
          const relative = index - motion.value
          const distance = Math.abs(relative)
          const direction = Math.sign(relative || 1)
          const emphasis = Math.max(0, 1 - distance)
          const isSide = distance > 0.55

          card.visible = distance < 4.8
          card.position.x = isSide ? direction * (2.72 + Math.max(0, distance - 1) * 1.22) : relative * 1.2
          card.position.y = 0.02 - Math.min(distance, 3) * 0.055
          card.position.z = -Math.min(distance, 4) * 1.18
          card.rotation.x = 0.025
          card.rotation.y = isSide ? -direction * 0.045 : -0.025
          card.rotation.z = Math.sin(elapsed * 0.22 + index) * 0.002

          const heightScale = 1.1 - Math.min(distance, 3) * 0.055
          const widthScale = isSide ? 0.22 + Math.max(0, 1.5 - distance) * 0.06 : 1.19
          card.scale.set(widthScale, heightScale, 1)

          const front = card.material[4] as THREE.ShaderMaterial
          if (index === activeIndex && textureReady[index] && scanStarts[index] === -Infinity) {
            scanStarts[index] = elapsed + 0.18
          }
          const scanElapsed = elapsed - scanStarts[index]
          const rawScanProgress = index === activeIndex ? Math.max(0, Math.min(1, scanElapsed / 1.65)) : 0
          const scanProgress = rawScanProgress * rawScanProgress * (3 - 2 * rawScanProgress)

          front.uniforms.uActive.value = Math.pow(emphasis, 0.72)
          front.uniforms.uCrop.value = Math.min(1, distance / 1.5)
          front.uniforms.uTime.value = elapsed + index * 0.23
          front.uniforms.uScanProgress.value = scanProgress
        })

        renderer.render(scene, camera)
      }
      render()

      return () => {
        cancelAnimationFrame(frame)
        window.clearTimeout(wheelTimer)
        resizeObserver.disconnect()
        canvas.removeEventListener('pointerdown', onPointerDown)
        canvas.removeEventListener('pointermove', onPointerMove)
        canvas.removeEventListener('pointerup', onPointerUp)
        canvas.removeEventListener('pointercancel', onPointerUp)
        canvas.removeEventListener('wheel', onWheel)
        gsap.killTweensOf(motion)
        gsap.killTweensOf(camera.position)
        cards.forEach((card) => {
          card.geometry.dispose()
          card.material.forEach((material) => material.dispose())
          card.children.forEach((child) => {
            if (child instanceof THREE.LineSegments) {
              child.geometry.dispose()
              ;(child.material as THREE.Material).dispose()
            }
          })
        })
        textures.forEach((texture) => texture.dispose())
        renderer.dispose()
        apiRef.current = null
      }
    }, [albums])

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        apiRef.current?.step(1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        apiRef.current?.step(-1)
      } else if (event.key === 'Enter') {
        onOpenRef.current(activeIndexRef.current)
      }
    }

    return (
      <div
        ref={hostRef}
        className="album-carousel-3d"
        onKeyDown={onKeyDown}
        tabIndex={0}
        role="listbox"
        aria-label="Prism 风格横向专辑封面列表"
      >
        <canvas ref={canvasRef} className="album-carousel-canvas" />
      </div>
    )
  },
)
