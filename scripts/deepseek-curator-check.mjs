import assert from 'node:assert/strict'
import {
  DeepSeekCurator,
  requestedTrackCount,
  validateResult,
} from '../electron/deepseek-curator.mjs'

const candidates = [1, 2, 3, 4, 5, 6].map((id) => ({
  track: {
    id,
    name: `候选歌曲 ${id}`,
    artists: '测试歌手',
    album: '测试专辑',
    cover: '',
    duration: 180000,
  },
  lyricExcerpt: `第 ${id} 首歌的歌词`,
  context: '运动会需要燃一点的歌',
}))

const payload = {
  title: '运动会燃向歌单',
  summary: '选择节奏明确、情绪积极的歌曲',
  confidence: 0.87,
  items: [1, 2, 3, 4, 5].map((trackId) => ({
    trackId,
    reason: '鼓点明显，适合运动会现场',
    confidence: 0.8,
  })),
}

const fetchImpl = async () => ({
  ok: true,
  json: async () => ({
    choices: [{ message: { content: JSON.stringify(payload) } }],
  }),
  text: async () => '',
})

const curator = new DeepSeekCurator({
  apiKey: 'test-key',
  fetchImpl,
})
const result = await curator.curate({
  query: '运动会，燃一点，但不要太土',
  candidates,
  historyIds: [2],
})
assert.equal(result.provider, 'deepseek')
assert.equal(result.items.length, 5)
assert.equal(result.title, '运动会燃向歌单')

assert.equal(requestedTrackCount('给我三首适合跑步的歌'), 3)
const limited = validateResult(payload, candidates, '只要三首适合跑步的歌', 'deepseek-chat')
assert.equal(limited.items.length, 3)

assert.throws(
  () =>
    validateResult(
      { ...payload, items: [{ trackId: 999, reason: '不存在的歌曲' }] },
      candidates,
      '运动会',
      'deepseek-chat',
    ),
  /不存在的歌曲 ID/,
)

const unauthorizedCurator = new DeepSeekCurator({
  apiKey: 'invalid-key',
  fetchImpl: async () => ({
    ok: false,
    status: 401,
    text: async () => '{"error":{"message":"Authentication Fails"}}',
  }),
})
await assert.rejects(
  () =>
    unauthorizedCurator.curate({
      query: '运动会燃一点的歌',
      candidates,
      historyIds: [],
    }),
  /API Key 无效或已失效/,
)

console.log('DeepSeek curator check passed: variable count, explicit count, and ID validation verified')
