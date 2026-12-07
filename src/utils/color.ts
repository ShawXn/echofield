/**
 * 从封面图里取两个颜色（主色 / 副色），驱动地形配色。
 * 封面 CDN 可能不带 CORS，取不到就退回默认配色 —— 不能因此让播放崩掉。
 */

export type Palette = { a: string; b: string }

export const DEFAULT_PALETTE: Palette = { a: '#3f8ea8', b: '#e7cf9c' }

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / d + 2) / 6
    else h = ((r - g) / d + 4) / 6
  }
  return [h, s, l]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export async function extractPalette(url: string): Promise<Palette> {
  if (!url) return DEFAULT_PALETTE

  const img = new Image()
  img.crossOrigin = 'anonymous'

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('cover load failed'))
    img.src = url
  })

  const size = 32
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return DEFAULT_PALETTE

  ctx.drawImage(img, 0, 0, size, size)
  // 跨域被污染时这里会抛异常，交给外层兜底
  const { data } = ctx.getImageData(0, 0, size, size)

  let best = { score: -1, h: 0.55, s: 0.4, l: 0.5 }
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha < 200) continue
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2])
    // 偏好中等亮度、较高饱和度的颜色；太黑太白的不要
    if (l < 0.16 || l > 0.86) continue
    const score = s * 1.4 + (1 - Math.abs(l - 0.5)) * 0.6
    if (score > best.score) best = { score, h, s, l }
  }

  if (best.score < 0) return DEFAULT_PALETTE

  const a = hslToHex(best.h, clamp(best.s * 1.05, 0.34, 0.92), clamp(best.l, 0.34, 0.62))
  // 副色取对比色相位，偏暖
  const b = hslToHex((best.h + 0.42) % 1, clamp(best.s * 0.95, 0.4, 0.9), clamp(best.l + 0.22, 0.5, 0.78))
  return { a, b }
}

function hslToHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12
    const amp = s * Math.min(l, 1 - l)
    const c = l - amp * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))
    return Math.round(255 * c)
  }
  const hex = (v: number) => v.toString(16).padStart(2, '0')
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`
}

export function tryExtractPalette(url: string): Promise<Palette> {
  return extractPalette(url).catch(() => DEFAULT_PALETTE)
}
