export type LyricWord = {
  time: number
  duration: number
  text: string
}

export type LyricLine = {
  time: number
  text: string
  end?: number
  words?: LyricWord[]
}

/** 字幕略早于音频时间进入，抵消状态刷新和视觉凝形耗时 */
export const LYRIC_LEAD_SECONDS = 0.22

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

/** 解析 LRC，返回按时间升序的歌词行 */
export function parseLrc(raw: string): LyricLine[] {
  if (!raw) return []
  const out: LyricLine[] = []

  for (const line of raw.split(/\r?\n/)) {
    const stamps = [...line.matchAll(STAMP)]
    if (stamps.length === 0) continue

    const text = line.replace(STAMP, '').trim()
    if (!text) continue

    for (const s of stamps) {
      const min = Number(s[1])
      const sec = Number(s[2])
      const frac = s[3] ? Number(s[3].padEnd(3, '0').slice(0, 3)) / 1000 : 0
      out.push({ time: min * 60 + sec + frac, text })
    }
  }

  return addLineEnds(out)
}

/**
 * 解析网易云逐字歌词。
 * 示例：[17880,4140](17880,310,0)感(18190,410,0)觉(18600,330,0)很...
 */
export function parseYrc(raw: string): LyricLine[] {
  if (!raw) return []
  const out: LyricLine[] = []
  const header = /^\[(\d+),(\d+)\]/
  const wordPattern = /\((\d+),(\d+),\d+\)([^()]*)/g

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim()
    const head = header.exec(line)
    if (!head) continue

    const body = line.slice(head[0].length)
    const words: LyricWord[] = []
    for (const match of body.matchAll(wordPattern)) {
      const text = match[3]
      if (!text) continue
      words.push({
        time: Number(match[1]) / 1000,
        duration: Math.max(1, Number(match[2])) / 1000,
        text,
      })
    }
    const text = words.map((word) => word.text).join('').trim()
    if (!text) continue

    const start = Number(head[1]) / 1000
    out.push({
      time: start,
      end: (Number(head[1]) + Number(head[2])) / 1000,
      text,
      words,
    })
  }

  return addLineEnds(out)
}

function addLineEnds(lines: LyricLine[]): LyricLine[] {
  return lines
    .sort((a, b) => a.time - b.time)
    .map((line, index, sorted) => ({
      ...line,
      end: line.end ?? sorted[index + 1]?.time,
    }))
}

/** 二分查找当前时间对应的歌词下标，没有则返回 -1 */
export function findLyricIndex(lines: LyricLine[], time: number): number {
  let lo = 0
  let hi = lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].time <= time) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}
