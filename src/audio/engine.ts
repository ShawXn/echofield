/**
 * 音频引擎：负责播放、频谱分析与节拍检测。
 *
 * 关键点：网易云 CDN 返回 Access-Control-Allow-Origin: *，
 * 所以 <audio crossOrigin="anonymous"> + createMediaElementSource 可以正常
 * 读取音频数据做实时分析，不需要任何服务端音频代理。
 */

export type Levels = {
  bass: number
  mid: number
  treble: number
  level: number
  beat: boolean
  /** 节拍冲击值，0→1 后自然衰减，用于驱动镜头和形变 */
  pulse: number
}

const EMPTY: Levels = { bass: 0, mid: 0, treble: 0, level: 0, beat: false, pulse: 0 }

export class AudioEngine {
  readonly audio: HTMLAudioElement

  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private freq: Uint8Array | null = null
  private smoothed: Levels = { ...EMPTY }
  private bassHistory: number[] = []
  private lastBeatAt = 0

  constructor() {
    const el = new Audio()
    el.crossOrigin = 'anonymous' // 必须在设置 src 之前
    el.preload = 'auto'
    el.volume = 0.9
    this.audio = el
  }

  /** 必须在用户手势里调用（浏览器自动播放策略） */
  private ensureGraph() {
    if (this.ctx) return
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext
    const ctx: AudioContext = new Ctor()
    const source = ctx.createMediaElementSource(this.audio)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.78
    source.connect(analyser)
    analyser.connect(ctx.destination)
    this.ctx = ctx
    this.analyser = analyser
    this.freq = new Uint8Array(analyser.frequencyBinCount)
  }

  async loadAndPlay(url: string) {
    this.ensureGraph()
    if (this.ctx?.state === 'suspended') await this.ctx.resume()
    if (this.audio.src !== url) this.audio.src = url
    await this.audio.play()
  }

  async resume() {
    this.ensureGraph()
    if (this.ctx?.state === 'suspended') await this.ctx.resume()
    if (this.audio.paused) await this.audio.play()
  }

  pause() {
    this.audio.pause()
  }

  seek(seconds: number) {
    if (Number.isFinite(seconds)) this.audio.currentTime = seconds
  }

  setVolume(v: number) {
    this.audio.volume = Math.max(0, Math.min(1, v))
  }

  /** 把当前频谱按对数刻度重采样进外部数组（给着色器用） */
  readSpectrum(out: Uint8Array) {
    if (!this.analyser || !this.freq) return
    this.analyser.getByteFrequencyData(this.freq as Uint8Array<ArrayBuffer>)

    const n = out.length
    const lo = 1
    const hi = Math.floor(this.freq.length * 0.55)
    const ratio = hi / lo

    for (let i = 0; i < n; i++) {
      const a = Math.max(lo, Math.floor(lo * Math.pow(ratio, i / n)))
      const b = Math.max(a + 1, Math.floor(lo * Math.pow(ratio, (i + 1) / n)))
      let sum = 0
      for (let j = a; j < b; j++) sum += this.freq[j]
      out[i] = sum / (b - a)
    }
  }

  levels(): Levels {
    if (!this.analyser || !this.freq || !this.ctx) return EMPTY
    this.analyser.getByteFrequencyData(this.freq as Uint8Array<ArrayBuffer>)

    const binHz = this.ctx.sampleRate / this.analyser.fftSize
    const band = (lo: number, hi: number) => {
      const a = Math.max(0, Math.floor(lo / binHz))
      const b = Math.min(this.freq!.length - 1, Math.ceil(hi / binHz))
      let sum = 0
      for (let i = a; i <= b; i++) sum += this.freq![i]
      return sum / Math.max(1, b - a + 1) / 255
    }

    const bass = band(20, 160)
    const mid = band(160, 2000)
    const treble = band(2000, 9000)
    const level = band(20, 12000)

    // 节拍：低频能量的滑动均值 + 迟滞阈值
    this.bassHistory.push(bass)
    if (this.bassHistory.length > 43) this.bassHistory.shift()
    const mean = this.bassHistory.reduce((a, b) => a + b, 0) / this.bassHistory.length
    const now = performance.now()
    const isBeat = bass > mean * 1.32 + 0.03 && bass > 0.16 && now - this.lastBeatAt > 200
    if (isBeat) this.lastBeatAt = now

    // 指数平滑，避免视觉抖动
    const k = 0.32
    this.smoothed.bass += (bass - this.smoothed.bass) * k
    this.smoothed.mid += (mid - this.smoothed.mid) * k
    this.smoothed.treble += (treble - this.smoothed.treble) * k
    this.smoothed.level += (level - this.smoothed.level) * k
    this.smoothed.beat = isBeat
    this.smoothed.pulse = isBeat ? 1 : this.smoothed.pulse * 0.9

    return { ...this.smoothed }
  }

  dispose() {
    try {
      this.audio.pause()
      this.audio.src = ''
    } catch {
      /* noop */
    }
    this.ctx?.close()
    this.ctx = null
    this.analyser = null
    this.freq = null
  }
}
