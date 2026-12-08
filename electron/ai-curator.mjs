import natural from 'natural'

const SCENES = {
  commute: {
    label: '通勤',
    examples: [
      '在地铁上听一点轻快但不过分吵的歌',
      '早上坐公交去学校，想听有节奏的歌',
      '下班路上需要一点轻松的音乐',
      '骑车经过城市街道时听的歌',
      '开车堵在路上不要太吵',
    ],
  },
  focus: {
    label: '专注',
    examples: [
      '写代码和做作业时听的歌',
      '需要安静专注不要有人声干扰',
      '学习时循环播放的背景音乐',
      '图书馆里适合长时间工作的音乐',
      '做项目时保持思路稳定',
    ],
  },
  sleep: {
    label: '睡前',
    examples: [
      '晚上准备睡觉时听一些慢歌',
      '睡前放松不要激烈的音乐',
      '失眠的时候想听温柔安静的声音',
      '深夜关灯后适合听的歌',
      '帮助放松情绪准备入睡',
    ],
  },
  workout: {
    label: '运动',
    examples: [
      '跑步健身时听有力量节奏快的歌',
      '运动需要鼓点明显能提神的音乐',
      '锻炼时听燃一点的歌曲',
      '提升心率适合冲刺的歌',
      '力量训练需要强烈节拍',
    ],
  },
  melancholy: {
    label: '独处',
    examples: [
      '一个人待着想听伤感一点的歌',
      '心情低落时适合安静停留的音乐',
      '下雨天独自回忆过去',
      '深夜有点孤独想听慢歌',
      '情绪复杂需要被理解的歌',
    ],
  },
  night: {
    label: '夜晚',
    examples: [
      '夜晚城市里散步听的歌',
      '凌晨开车经过灯光街道',
      '深夜房间里的氛围音乐',
      '晚上放松但不想马上睡觉',
      '夜色安静带一点迷幻感',
    ],
  },
}

const SCENE_KEYWORDS = {
  commute: ['通勤', '地铁', '公交', '路上', '开车', '轻快', '节奏', '城市'],
  focus: ['专注', '学习', '工作', '写代码', '安静', '背景', '纯音乐', '集中'],
  sleep: ['睡', '失眠', '放松', '温柔', '安静', '深夜', '慢', '摇篮'],
  workout: ['跑步', '运动', '健身', '燃', '力量', '冲刺', '鼓点', '提神'],
  melancholy: ['难过', '伤感', '孤独', '低落', '回忆', '雨', '哭', '想念'],
  night: ['夜', '凌晨', '迷幻', '灯光', '城市', '氛围', '散步', '月色'],
}

function tokenize(text) {
  const normalized = String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{Script=Han}a-z0-9]+/gu, ' ')
    .trim()
  if (!normalized) return []
  const tokens = normalized.split(/\s+/).filter(Boolean)
  const compact = normalized.replace(/\s+/g, '')
  for (let index = 0; index < compact.length - 1; index++) {
    tokens.push(compact.slice(index, index + 2))
  }
  return tokens
}

function candidateText(candidate) {
  const track = candidate.track
  return [
    track.name,
    track.artists,
    track.album,
    candidate.lyricExcerpt,
    candidate.context,
  ]
    .filter(Boolean)
    .join(' ')
}

function requestedTrackCount(query) {
  const digitMatch = String(query).match(/(\d{1,2})\s*首/)
  if (digitMatch) return Math.max(1, Math.min(15, Number(digitMatch[1])))
  const chineseCounts = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
  const chineseMatch = String(query).match(/([一两二三四五六七八九十])\s*首/)
  return chineseMatch ? chineseCounts[chineseMatch[1]] : null
}

function parseCurationPayload(serialized, rankedById) {
  let payload
  try {
    payload = JSON.parse(serialized)
  } catch {
    throw new Error('AI 返回的内容不是有效 JSON')
  }

  if (
    payload?.version !== 1 ||
    typeof payload.scene !== 'string' ||
    typeof payload.sceneLabel !== 'string' ||
    !Array.isArray(payload.items)
  ) {
    throw new Error('AI 歌单 JSON 结构不完整')
  }

  const seen = new Set()
  const items = payload.items.map((item, index) => {
    const trackId = Number(item?.trackId)
    const ranked = rankedById.get(trackId)
    if (!ranked) throw new Error(`AI 返回了不存在的歌曲 ID：${item?.trackId}`)
    if (seen.has(trackId)) throw new Error(`AI 返回了重复歌曲 ID：${trackId}`)
    if (Number(item.position) !== index + 1) {
      throw new Error('AI 歌单的播放顺序不连续')
    }
    if (typeof item.reason !== 'string' || item.reason.trim().length < 4) {
      throw new Error(`歌曲 ${trackId} 缺少有效推荐理由`)
    }
    seen.add(trackId)
    return {
      track: ranked.track,
      score: ranked.score,
      reason: item.reason.trim(),
    }
  })

  if (items.length === 0) throw new Error('AI 没有返回可用歌曲')
  return {
    scene: payload.scene,
    sceneLabel: payload.sceneLabel,
    confidence: Number(payload.confidence) || 0,
    model: String(payload.model || 'local-naive-bayes-v1'),
    items,
  }
}

export class LocalAiCurator {
  constructor() {
    this.classifier = new natural.BayesClassifier()
    for (const [scene, config] of Object.entries(SCENES)) {
      config.examples.forEach((example) => this.classifier.addDocument(tokenize(example), scene))
    }
    this.classifier.train()
  }

  classifyQuery(query) {
    const classes = this.classifier.getClassifications(tokenize(query))
    const sorted = [...classes].sort((left, right) => right.value - left.value)
    const total = classes.reduce((sum, item) => sum + Math.max(0, item.value), 0) || 1
    const probabilities = Object.fromEntries(
      classes.map((item) => [item.label, Math.max(0, item.value) / total]),
    )
    const scene = sorted[0]?.label ?? 'focus'
    return {
      scene,
      label: SCENES[scene]?.label ?? '专注',
      confidence: Number(probabilities[scene] ?? 0),
      probabilities,
    }
  }

  scoreCandidate(candidate, scene, historyIds) {
    const track = candidate.track
    const text = candidateText(candidate)
    const classes = this.classifier.getClassifications(tokenize(text))
    const sorted = [...classes].sort((left, right) => right.value - left.value)
    const total = classes.reduce((sum, item) => sum + Math.max(0, item.value), 0) || 1
    const probabilities = Object.fromEntries(
      classes.map((item) => [item.label, Math.max(0, item.value) / total]),
    )
    const aiScore = Number(
      probabilities[scene] ?? (sorted[0]?.label === scene ? 0.7 : 0.1),
    )
    const keywordScore = (SCENE_KEYWORDS[scene] ?? []).reduce(
      (score, keyword) => score + (text.includes(keyword) ? 0.04 : 0),
      0,
    )
    const historyScore = historyIds.has(Number(track.id)) ? 0.12 : 0
    return aiScore + keywordScore + historyScore
  }

  curate({ query, candidates, historyIds = [], rejectedScenes = [] }) {
    if (!Array.isArray(candidates) || candidates.length === 0) {
      throw new Error('没有可用于 AI 策展的候选歌曲')
    }
    const classified = this.classifyQuery(query)
    const recent = new Set(historyIds.map(Number))
    const uniqueCandidates = new Map()
    for (const candidate of candidates) {
      const track = candidate?.track
      if (!track?.id || !track.name || !track.artists) continue
      if (String(track.name).length > 72) continue
      uniqueCandidates.set(Number(track.id), candidate)
    }
    const rankedAll = [...uniqueCandidates.values()]
      .map((candidate) => {
        const score = this.scoreCandidate(candidate, classified.scene, recent)
        const text = candidateText(candidate)
        const matches = (SCENE_KEYWORDS[classified.scene] ?? []).filter((keyword) =>
          text.includes(keyword),
        )
        return {
          track: candidate.track,
          score,
          reason: matches.length
            ? `${classified.label}场景命中：${matches.slice(0, 3).join('、')}`
            : `${classified.label}语境匹配度 ${Math.round(Math.min(1, score) * 100)}%`,
        }
      })
      .sort((left, right) => right.score - left.score)

    if (rankedAll.length === 0) throw new Error('AI 没有找到与场景匹配的歌曲')
    const requestedCount = requestedTrackCount(query)
    const ranked = requestedCount
      ? rankedAll.slice(0, requestedCount)
      : (() => {
          const threshold = Math.max(0.35, rankedAll[0].score - 0.18)
          const strongMatches = rankedAll.filter((item) => item.score >= threshold).slice(0, 14)
          return strongMatches.length >= 5
            ? strongMatches
            : rankedAll.slice(0, Math.min(5, rankedAll.length))
        })()
    const rejected = rejectedScenes.find((item) => item.scene === classified.scene)
    const confidencePenalty = Math.min(0.18, Number(rejected?.count ?? 0) * 0.03)
    const confidence = Math.max(0.01, classified.confidence - confidencePenalty)
    const rankedById = new Map(ranked.map((item) => [Number(item.track.id), item]))
    const contract = {
      version: 1,
      scene: classified.scene,
      sceneLabel: classified.label,
      confidence,
      model: 'local-naive-bayes-v1',
      items: ranked.map((item, index) => ({
        trackId: Number(item.track.id),
        position: index + 1,
        reason: item.reason,
      })),
    }
    const rawJson = JSON.stringify(contract)
    return {
      ...parseCurationPayload(rawJson, rankedById),
      rawJson,
    }
  }
}
