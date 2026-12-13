import * as THREE from 'three'
import type { AudioEngine } from '../audio/engine'
import { DEFAULT_PALETTE, type Palette } from '../utils/color'

const PARTICLE_COUNT = 520
const WIND_POINTS = 88
const MAX_PIXEL_RATIO = 1.35
const TARGET_FPS = 30

const particleVertexShader = /* glsl */ `
  attribute float aScale;
  attribute float aSeed;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uBass;
  uniform float uLevel;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float drift = uTime * (0.09 + aSeed * 0.045);

    p.x += sin(drift + aSeed * 9.0) * 1.5;
    p.y += sin(drift * 1.35 + aSeed * 17.0) * 0.45 + uBass * (1.0 + aSeed * 2.2);
    p.z += cos(drift * 0.72 + aSeed * 11.0) * 1.2;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aScale * uPixelRatio * (110.0 / max(4.0, -mv.z)) * (1.0 + uLevel * 0.7);
    gl_Position = projectionMatrix * mv;

    vColor = aColor;
    vAlpha = mix(0.15, 0.82, aSeed);
  }
`

const particleFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float distanceToCenter = length(gl_PointCoord - 0.5);
    float halo = smoothstep(0.5, 0.04, distanceToCenter);
    float core = smoothstep(0.16, 0.0, distanceToCenter);
    gl_FragColor = vec4(vColor + core * 0.35, halo * vAlpha);
  }
`

type WindRibbon = {
  line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
  baseY: number
  baseZ: number
  phase: number
}

export class Visualizer {
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private particles: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private ribbons: WindRibbon[] = []
  private startedAt = performance.now()
  private pulse = 0
  private raf = 0
  private active = true
  private lastFrameAt = 0
  private resizeObserver: ResizeObserver | null = null
  private disposed = false

  constructor(
    private canvas: HTMLCanvasElement,
    private engine: AudioEngine,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO))
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 260)
    this.camera.position.set(0, 2.4, 22)
    this.camera.lookAt(0, 1.2, -28)

    this.particles = this.createParticleField()
    this.scene.add(this.particles)
    this.createWindRibbons()

    this.resize()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas)
    this.loop()
  }

  private createParticleField() {
    const positions = new Float32Array(PARTICLE_COUNT * 3)
    const colors = new Float32Array(PARTICLE_COUNT * 3)
    const scales = new Float32Array(PARTICLE_COUNT)
    const seeds = new Float32Array(PARTICLE_COUNT)
    const colorA = new THREE.Color(DEFAULT_PALETTE.a)
    const colorB = new THREE.Color(DEFAULT_PALETTE.b)
    const color = new THREE.Color()

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const depth = Math.random()
      positions[i * 3] = (Math.random() - 0.5) * 96
      positions[i * 3 + 1] = -6 + Math.random() * 30
      positions[i * 3 + 2] = -50 + depth * 72
      scales[i] = 0.45 + Math.pow(Math.random(), 2.8) * 4.8
      seeds[i] = Math.random()
      color.copy(colorA).lerp(colorB, 0.18 + Math.random() * 0.68)
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1))
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBass: { value: 0 },
        uLevel: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO) },
      },
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    return new THREE.Points(geometry, material)
  }

  private createWindRibbons() {
    const ribbonSettings = [
      { y: 1.2, z: -34, phase: 0.2, opacity: 0.18 },
      { y: 5.4, z: -43, phase: 2.2, opacity: 0.11 },
    ]

    ribbonSettings.forEach((settings) => {
      const positions = new Float32Array(WIND_POINTS * 3)
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))

      const material = new THREE.LineBasicMaterial({
        color: DEFAULT_PALETTE.a,
        transparent: true,
        opacity: settings.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })

      const line = new THREE.Line(geometry, material)
      this.scene.add(line)
      this.ribbons.push({
        line,
        baseY: settings.y,
        baseZ: settings.z,
        phase: settings.phase,
      })
    })
  }

  setPalette(palette: Palette) {
    const positions = this.particles.geometry.getAttribute('position')
    const colors = this.particles.geometry.getAttribute('aColor')
    const seeds = this.particles.geometry.getAttribute('aSeed')
    const colorA = new THREE.Color(palette.a)
    const colorB = new THREE.Color(palette.b)
    const color = new THREE.Color()

    for (let i = 0; i < positions.count; i++) {
      const seed = seeds.getX(i)
      color.copy(colorA).lerp(colorB, 0.16 + seed * 0.74)
      color.offsetHSL(0, 0, seed * 0.08)
      colors.setXYZ(i, color.r, color.g, color.b)
    }
    colors.needsUpdate = true

    this.ribbons.forEach((ribbon, index) => {
      ribbon.line.material.color.set(index % 2 === 0 ? palette.a : palette.b)
    })
  }

  setActive(active: boolean) {
    if (this.active === active || this.disposed) return
    this.active = active
    if (active) {
      this.lastFrameAt = 0
      if (!this.raf) this.loop()
    } else {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
  }

  private loop = () => {
    if (this.disposed || !this.active) {
      this.raf = 0
      return
    }
    this.raf = requestAnimationFrame(this.loop)

    const now = performance.now()
    if (now - this.lastFrameAt < 1000 / TARGET_FPS) return
    this.lastFrameAt = now
    const time = (now - this.startedAt) / 1000
    const levels = this.engine.levels()
    this.pulse += (levels.pulse - this.pulse) * 0.2

    const uniforms = this.particles.material.uniforms
    uniforms.uTime.value = time
    uniforms.uBass.value = levels.bass + this.pulse * 0.25
    uniforms.uLevel.value = levels.level

    this.ribbons.forEach((ribbon, ribbonIndex) => {
      const positions = ribbon.line.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < WIND_POINTS; i++) {
        const progress = i / (WIND_POINTS - 1)
        const x = -52 + progress * 104
        const y =
          ribbon.baseY +
          Math.sin(x * 0.075 + time * 0.24 + ribbon.phase) * 1.9 +
          Math.sin(x * 0.19 - time * 0.16 + ribbon.phase) * 0.7 +
          levels.bass * Math.sin(x * 0.055 + time * 0.4) * (2.2 + ribbonIndex * 0.6)
        const z =
          ribbon.baseZ +
          Math.cos(x * 0.06 + time * 0.18 + ribbon.phase) * 3.1 +
          this.pulse * 1.8
        positions.setXYZ(i, x, y, z)
      }
      positions.needsUpdate = true
      ribbon.line.material.opacity =
        (0.05 + ribbonIndex * -0.008) + levels.level * 0.18 + this.pulse * 0.05
    })

    this.camera.position.x = Math.sin(time * 0.08) * 1.8
    this.camera.position.y = 2.4 + Math.sin(time * 0.13) * 0.28 + levels.bass * 0.28
    this.camera.position.z = 22 - this.pulse * 0.7
    this.particles.rotation.y = Math.sin(time * 0.035) * 0.028

    this.renderer.render(this.scene, this.camera)
  }

  private resize() {
    const parent = this.canvas.parentElement
    const width = parent?.clientWidth || window.innerWidth
    const height = parent?.clientHeight || window.innerHeight
    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)

    this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
    this.particles.material.uniforms.uPixelRatio.value = pixelRatio
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.resizeObserver?.disconnect()
    this.particles.geometry.dispose()
    this.particles.material.dispose()
    this.ribbons.forEach((ribbon) => {
      ribbon.line.geometry.dispose()
      ribbon.line.material.dispose()
    })
    this.ribbons = []
    this.renderer.dispose()
  }
}
