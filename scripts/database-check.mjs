import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { EchofieldDatabase } from '../electron/database.mjs'

const testPath = path.join(os.tmpdir(), `echofield-db-check-${randomUUID()}.sqlite`)
const businessTables = [
  'tracks',
  'playlists',
  'playlist_items',
  'listening_sessions',
  'ai_curations',
  'settings',
]
const track = {
  id: 9001,
  name: '数据库测试曲目',
  artists: '测试歌手',
  album: '测试专辑',
  cover: '',
  duration: 180,
}
const secondTrack = {
  id: 9002,
  name: '数据库测试曲目二',
  artists: '另一位测试歌手',
  album: '测试专辑二',
  cover: '',
  duration: 210,
}

let database = await EchofieldDatabase.open(testPath)
try {
  const tables = database
    .all("SELECT name FROM sqlite_master WHERE type = 'table'")
    .map((item) => item.name)
  for (const table of businessTables) {
    assert.ok(tables.includes(table), `missing table: ${table}`)
  }

  database.cacheTracks([track, secondTrack])
  assert.equal(database.listCachedTracks().length, 2)

  const saved = database.saveCuration({
    id: 'db-check-playlist',
    name: '数据库检查',
    query: '学习时听的歌',
    scene: 'focus',
    model: 'local-naive-bayes-v1',
    confidence: 0.8,
    items: [
      { track, reason: '专注场景命中：学习' },
      { track: secondTrack, reason: '节奏稳定，适合长时间工作' },
    ],
  })
  assert.equal(saved.items.length, 2)

  const feedback = database.recordCurationFeedback(saved.id, 'helpful')
  assert.equal(feedback.feedback, 'helpful')

  database.recordListening({
    track,
    startedAt: Date.now() - 60_000,
    endedAt: Date.now(),
    playedSeconds: 60,
    context: 'focus',
  })
  assert.equal(database.getStats().feedback.helpful, 1)

  const edited = database.updatePlaylist(saved.id, {
    name: '数据库检查 · 已编辑',
    items: [
      { trackId: secondTrack.id, reason: '手动调整到第一位，保留稳定节奏' },
      { trackId: track.id, reason: '手动保留的专注场景推荐理由' },
    ],
  })
  assert.equal(edited.name, '数据库检查 · 已编辑')
  assert.deepEqual(
    edited.items.map((item) => item.id),
    [secondTrack.id, track.id],
  )
  assert.equal(edited.feedback, '')
  assert.throws(
    () =>
      database.updatePlaylist(saved.id, {
        name: '非法重复',
        items: [
          { trackId: track.id, reason: '第一条有效理由' },
          { trackId: track.id, reason: '第二条有效理由' },
        ],
      }),
    /重复/,
  )

  database.close()
  database = await EchofieldDatabase.open(testPath)
  const restored = database.getPlaylist(saved.id)
  assert.equal(restored.name, '数据库检查 · 已编辑')
  assert.equal(restored.items[0].id, secondTrack.id)
  assert.equal(restored.items[0].reason, '手动调整到第一位，保留稳定节奏')
  assert.equal(restored.feedback, '')
  assert.equal(database.listCachedTracks().length, 2)
  console.log(
    `Database check passed: ${businessTables.length} business tables, CRUD edits, persistence and feedback verified`,
  )
} finally {
  database?.close()
  fs.rmSync(testPath, { force: true })
}
