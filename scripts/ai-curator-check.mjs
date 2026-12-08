import assert from 'node:assert/strict'
import { LocalAiCurator } from '../electron/ai-curator.mjs'

const curator = new LocalAiCurator()
const candidates = [
  {
    track: { id: 101, name: '清晨列车', artists: '测试歌手', album: '通勤', cover: '', duration: 210 },
    lyricExcerpt: '城市在路上轻轻醒来，脚步跟着节拍',
    context: '早上坐地铁通勤，想听轻快但不太吵的歌',
  },
  {
    track: { id: 102, name: '安静工作台', artists: '测试歌手', album: '专注', cover: '', duration: 190 },
    lyricExcerpt: '保持专注，让思路慢慢展开',
    context: '写代码和做作业时循环播放',
  },
  {
    track: { id: 103, name: '深夜呼吸', artists: '测试歌手', album: '睡前', cover: '', duration: 240 },
    lyricExcerpt: '关灯以后，让声音温柔地停下来',
    context: '失眠时想听安静放松的音乐',
  },
  {
    track: { id: 104, name: '冲刺心跳', artists: '测试歌手', album: '运动', cover: '', duration: 180 },
    lyricExcerpt: '鼓点加速，继续向前冲刺',
    context: '跑步健身需要明显节拍',
  },
]

const result = curator.curate({
  query: '写代码时想听安静、不打断思路的音乐',
  candidates,
  historyIds: [102],
  rejectedScenes: [],
})

assert.equal(result.scene, 'focus')
assert.ok(result.items.length >= 1)
assert.ok(result.items.every((item) => candidates.some((candidate) => candidate.track.id === item.track.id)))

const contract = JSON.parse(result.rawJson)
assert.equal(contract.version, 1)
assert.equal(contract.items.length, result.items.length)
contract.items.forEach((item, index) => {
  assert.equal(item.position, index + 1)
  assert.ok(candidates.some((candidate) => candidate.track.id === item.trackId))
  assert.ok(item.reason.length >= 4)
})

const limited = curator.curate({
  query: '学习时只要三首安静的歌',
  candidates,
  historyIds: [],
  rejectedScenes: [],
})
assert.equal(limited.items.length, 3)

console.log(`AI curator check passed: ${contract.sceneLabel}, ${contract.items.length} tracks`)
