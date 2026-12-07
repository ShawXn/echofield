import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { EchofieldDatabase } from '../electron/database.mjs'

const testPath = path.join(os.tmpdir(), `echofield-db-check-${randomUUID()}.sqlite`)
const track = {
  id: 9001,
  name: '数据库测试曲目',
  artists: '测试歌手',
  album: '测试专辑',
  cover: '',
  duration: 180,
}

let database = await EchofieldDatabase.open(testPath)
try {
  const tables = database
    .all("SELECT name FROM sqlite_master WHERE type = 'table'")
    .map((item) => item.name)
  for (const table of [
    'tracks',
    'playlists',
    'playlist_items',
    'listening_sessions',
    'ai_curations',
    'settings',
  ]) {
    assert.ok(tables.includes(table), `missing table: ${table}`)
  }

  database.cacheTracks([track])
  assert.equal(database.listCachedTracks().length, 1)

  const saved = database.saveCuration({
    id: 'db-check-playlist',
    name: '数据库检查',
    query: '学习时听的歌',
    scene: 'focus',
    model: 'local-naive-bayes-v1',
    confidence: 0.8,
    items: [{ track, reason: '专注场景命中：学习' }],
  })
  assert.equal(saved.items.length, 1)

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

  database.close()
  database = await EchofieldDatabase.open(testPath)
  assert.equal(database.getPlaylist(saved.id).feedback, 'helpful')
  assert.equal(database.listCachedTracks().length, 1)
  console.log(`Database check passed: ${tables.length} tables, persistence and feedback verified`)
} finally {
  database?.close()
  fs.rmSync(testPath, { force: true })
}
