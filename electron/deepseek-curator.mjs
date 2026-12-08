const CHINESE_COUNTS = {
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
}

function requestedTrackCount(query) {
  const digitMatch = String(query).match(/(\d{1,2})\s*首/)
  if (digitMatch) return Math.max(1, Math.min(15, Number(digitMatch[1])))
  const chineseMatch = String(query).match(/([一两二三四五六七八九十])\s*首/)
  if (chineseMatch) return CHINESE_COUNTS[chineseMatch[1]] ?? null
  return null
}

function parseJsonContent(content) {
  const text = String(content || '').trim()
  const withoutFence = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  try {
    return JSON.parse(withoutFence)
  } catch {
    const start = withoutFence.indexOf('{')
    const end = withoutFence.lastIndexOf('}')
    if (start >= 0 && end > start) return JSON.parse(withoutFence.slice(start, end + 1))
    throw new Error('DeepSeek 没有返回有效 JSON')
  }
}

function buildCandidateContext(candidates, historyIds) {
  const history = new Set(historyIds.map(Number))
  return candidates.map((candidate) => ({
    trackId: Number(candidate.track.id),
    name: String(candidate.track.name),
    artists: String(candidate.track.artists),
    album: String(candidate.track.album || ''),
    durationSeconds: Math.round(Number(candidate.track.duration || 0) / 1000),
    lyricExcerpt: String(candidate.lyricExcerpt || '').slice(0, 320),
    recentlyPlayed: history.has(Number(candidate.track.id)),
  }))
}

function validateResult(payload, candidates, query, model) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.items)) {
    throw new Error('DeepSeek 歌单结构不完整')
  }
  const candidatesById = new Map(
    candidates.map((candidate) => [Number(candidate.track.id), candidate.track]),
  )
  const seen = new Set()
  const items = []
  for (const item of payload.items) {
    const trackId = Number(item?.trackId)
    const track = candidatesById.get(trackId)
    if (!track) throw new Error(`DeepSeek 返回了不存在的歌曲 ID：${item?.trackId}`)
    if (seen.has(trackId)) continue
    const reason = String(item?.reason || '').trim()
    if (reason.length < 4) throw new Error(`歌曲 ${trackId} 缺少有效推荐理由`)
    seen.add(trackId)
    items.push({
      track,
      score: Math.max(0, Math.min(1, Number(item?.confidence ?? payload.confidence ?? 0.8))),
      reason: reason.slice(0, 160),
    })
  }

  const requestedCount = requestedTrackCount(query)
  const limited = items.slice(0, requestedCount ?? 15)
  if (limited.length === 0) throw new Error('DeepSeek 没有选择任何候选歌曲')
  return {
    title: String(payload.title || 'DeepSeek 场景歌单').slice(0, 40),
    summary: String(payload.summary || '').slice(0, 240),
    confidence: Math.max(
      0,
      Math.min(1, Number(payload.confidence ?? limited.reduce((sum, item) => sum + item.score, 0) / limited.length)),
    ),
    model,
    provider: 'deepseek',
    items: limited,
  }
}

export class DeepSeekCurator {
  constructor({
    apiKey,
    baseUrl = 'https://api.deepseek.com',
    model = 'deepseek-chat',
    fetchImpl = fetch,
  }) {
    this.apiKey = apiKey
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.model = model
    this.fetch = fetchImpl
  }

  async curate({ query, candidates, historyIds = [] }) {
    const safeCandidates = candidates
      .filter((candidate) => candidate?.track?.id && candidate?.track?.name)
      .slice(0, 32)
    if (safeCandidates.length === 0) throw new Error('没有可用于 DeepSeek 策展的候选歌曲')

    const requestedCount = requestedTrackCount(query)
    const candidateContext = buildCandidateContext(safeCandidates, historyIds)
    const systemPrompt = [
      '你是中文音乐策展人。你的任务是从给定候选歌曲中选出最符合用户场景的歌曲。',
      '重点理解活动、时间、情绪、能量、节奏、人声偏好、语言和“不要什么”。',
      '只能使用候选列表中真实存在的 trackId，禁止补充候选外的歌曲。',
      '优先精准而不是凑数量。默认选择4到15首；用户明确指定数量时必须遵从。',
      '如果候选质量不够，可以少选。不要因为候选有32首就固定返回12首。',
      '每首歌必须给出具体理由，说明它为什么符合该场景，禁止空泛套话。',
      '只输出一个JSON对象，不要Markdown，不要代码围栏。',
      'JSON结构：{"title":"歌单名","summary":"整体策展说明","confidence":0到1,'
        + '"items":[{"trackId":数字,"reason":"具体理由","confidence":0到1}]}',
    ].join('\n')
    const userPrompt = JSON.stringify(
      {
        userScene: query,
        requestedCount: requestedCount || '由你根据匹配质量决定',
        candidates: candidateContext,
      },
      null,
      2,
    )

    const response = await this.fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.35,
        max_tokens: 2200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    })
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      if (response.status === 401 || response.status === 403) {
        throw new Error('DeepSeek API Key 无效或已失效，请在模型设置中重新填写')
      }
      throw new Error(
        `DeepSeek 请求失败（HTTP ${response.status}）${errorBody ? `：${errorBody.slice(0, 180)}` : ''}`,
      )
    }
    const data = await response.json()
    const content = data?.choices?.[0]?.message?.content
    const parsed = parseJsonContent(content)
    const result = validateResult(parsed, safeCandidates, query, this.model)
    return {
      ...result,
      scene: 'deepseek',
      sceneLabel: result.title,
      rawJson: JSON.stringify(parsed),
    }
  }
}

export { parseJsonContent, requestedTrackCount, validateResult }
