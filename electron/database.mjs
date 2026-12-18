import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import initSqlJs from 'sql.js'

const require = createRequire(import.meta.url)

function rowsFromStatement(statement) {
  const rows = []
  while (statement.step()) rows.push(statement.getAsObject())
  return rows
}

export class EchofieldDatabase {
  static async open(filePath) {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
    const SQL = await initSqlJs({
      locateFile: () => wasmPath,
    })
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null
    const db = existing ? new SQL.Database(existing) : new SQL.Database()
    const store = new EchofieldDatabase(db, filePath)
    store.initialize()
    return store
  }

  constructor(db, filePath) {
    this.db = db
    this.filePath = filePath
  }

  initialize() {
    this.db.run(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS tracks (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        artists TEXT NOT NULL DEFAULT '',
        album TEXT NOT NULL DEFAULT '',
        cover TEXT NOT NULL DEFAULT '',
        duration INTEGER NOT NULL DEFAULT 0,
        is_favorite INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        query TEXT NOT NULL DEFAULT '',
        scene TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'ai',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playlist_items (
        playlist_id TEXT NOT NULL,
        track_id INTEGER NOT NULL,
        position INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (playlist_id, track_id),
        FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS listening_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        track_id INTEGER NOT NULL,
        started_at INTEGER NOT NULL,
        ended_at INTEGER NOT NULL,
        played_seconds INTEGER NOT NULL DEFAULT 0,
        context TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ai_curations (
        id TEXT PRIMARY KEY,
        query TEXT NOT NULL,
        scene TEXT NOT NULL,
        model TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        feedback TEXT NOT NULL DEFAULT '',
        feedback_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_playlist_items_position
        ON playlist_items(playlist_id, position);
      CREATE INDEX IF NOT EXISTS idx_listening_sessions_started
        ON listening_sessions(started_at DESC);
    `)
    this.ensureColumn('ai_curations', 'feedback', "TEXT NOT NULL DEFAULT ''")
    this.ensureColumn('ai_curations', 'feedback_at', 'INTEGER')
    this.persist()
  }

  ensureColumn(table, column, definition) {
    const columns = this.all(`PRAGMA table_info(${table})`)
    if (!columns.some((item) => item.name === column)) {
      this.db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }

  persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true })
    fs.writeFileSync(this.filePath, Buffer.from(this.db.export()))
  }

  all(sql, params = []) {
    const statement = this.db.prepare(sql)
    try {
      statement.bind(params)
      return rowsFromStatement(statement)
    } finally {
      statement.free()
    }
  }

  run(sql, params = []) {
    this.db.run(sql, params)
    this.persist()
  }

  upsertTrack(track) {
    this.db.run(
      `INSERT INTO tracks (id, name, artists, album, cover, duration, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         artists = excluded.artists,
         album = excluded.album,
         cover = excluded.cover,
         duration = excluded.duration,
         updated_at = excluded.updated_at`,
      [
        Number(track.id),
        String(track.name ?? ''),
        String(track.artists ?? ''),
        String(track.album ?? ''),
        String(track.cover ?? ''),
        Number(track.duration ?? 0),
        Date.now(),
      ],
    )
  }

  saveCuration({ id, name, query, scene, model, confidence, items }) {
    const now = Date.now()
    this.db.run('BEGIN TRANSACTION')
    try {
      for (const item of items) this.upsertTrack(item.track)
      this.db.run(
        `INSERT OR REPLACE INTO playlists
          (id, name, query, scene, kind, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ai', ?, ?)`,
        [id, name, query, scene, now, now],
      )
      this.db.run('DELETE FROM playlist_items WHERE playlist_id = ?', [id])
      items.forEach((item, index) => {
        this.db.run(
          `INSERT INTO playlist_items (playlist_id, track_id, position, reason)
           VALUES (?, ?, ?, ?)`,
          [id, Number(item.track.id), index, String(item.reason ?? '')],
        )
      })
      this.db.run(
        `INSERT OR REPLACE INTO ai_curations
          (id, query, scene, model, confidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, query, scene, model, Number(confidence ?? 0), now],
      )
      this.db.run('COMMIT')
      this.persist()
      return this.getPlaylist(id)
    } catch (error) {
      this.db.run('ROLLBACK')
      throw error
    }
  }

  listPlaylists() {
    return this.all(`
      SELECT p.*, COUNT(i.track_id) AS track_count,
             a.confidence, a.model, a.feedback, a.feedback_at
      FROM playlists p
      LEFT JOIN playlist_items i ON i.playlist_id = p.id
      LEFT JOIN ai_curations a ON a.id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `)
  }

  getPlaylist(id) {
    const playlist = this.all(
      `SELECT p.*, a.confidence, a.model, a.feedback, a.feedback_at
       FROM playlists p
       LEFT JOIN ai_curations a ON a.id = p.id
       WHERE p.id = ?`,
      [id],
    )[0]
    if (!playlist) return null
    const items = this.all(
      `SELECT i.position, i.reason, t.*
       FROM playlist_items i
       JOIN tracks t ON t.id = i.track_id
       WHERE i.playlist_id = ?
       ORDER BY i.position`,
      [id],
    )
    return { ...playlist, items }
  }

  updatePlaylist(id, payload) {
    const name = String(payload?.name ?? '').trim()
    if (name.length < 2 || name.length > 60) {
      throw new Error('歌单名称需为 2 到 60 个字符')
    }
    const items = Array.isArray(payload?.items) ? payload.items : []
    if (items.length === 0) throw new Error('歌单至少保留一首歌曲')

    const existingTrackIds = new Set(
      this.all('SELECT track_id FROM playlist_items WHERE playlist_id = ?', [id]).map((item) =>
        Number(item.track_id),
      ),
    )
    if (existingTrackIds.size === 0) throw new Error('没有找到可编辑的本地歌单')

    const seen = new Set()
    const normalizedItems = items.map((item) => {
      const trackId = Number(item?.trackId)
      const reason = String(item?.reason ?? '').trim()
      if (!existingTrackIds.has(trackId)) {
        throw new Error(`歌曲 ${trackId} 不在当前歌单中`)
      }
      if (seen.has(trackId)) throw new Error(`歌曲 ${trackId} 重复出现`)
      if (reason.length < 4 || reason.length > 160) {
        throw new Error('每首歌的推荐理由需为 4 到 160 个字符')
      }
      seen.add(trackId)
      return { trackId, reason }
    })

    const now = Date.now()
    this.db.run('BEGIN TRANSACTION')
    try {
      this.db.run('UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?', [name, now, id])
      this.db.run('DELETE FROM playlist_items WHERE playlist_id = ?', [id])
      normalizedItems.forEach((item, index) => {
        this.db.run(
          `INSERT INTO playlist_items (playlist_id, track_id, position, reason)
           VALUES (?, ?, ?, ?)`,
          [id, item.trackId, index, item.reason],
        )
      })
      // Manual edits make the previous AI-result feedback no longer applicable.
      this.db.run(
        "UPDATE ai_curations SET feedback = '', feedback_at = NULL WHERE id = ?",
        [id],
      )
      this.db.run('COMMIT')
      this.persist()
      return this.getPlaylist(id)
    } catch (error) {
      this.db.run('ROLLBACK')
      throw error
    }
  }

  recordCurationFeedback(id, feedback) {
    if (!['helpful', 'not_for_me'].includes(feedback)) {
      throw new Error('不支持的 AI 歌单反馈')
    }
    this.db.run('UPDATE ai_curations SET feedback = ?, feedback_at = ? WHERE id = ?', [
      feedback,
      Date.now(),
      id,
    ])
    this.persist()
    return this.getPlaylist(id)
  }

  deletePlaylist(id) {
    this.db.run('DELETE FROM playlists WHERE id = ?', [id])
    this.persist()
    return true
  }

  setFavorite(track, favorite) {
    this.upsertTrack(track)
    this.db.run('UPDATE tracks SET is_favorite = ?, updated_at = ? WHERE id = ?', [
      favorite ? 1 : 0,
      Date.now(),
      Number(track.id),
    ])
    this.persist()
    return favorite
  }

  listFavorites() {
    return this.all('SELECT * FROM tracks WHERE is_favorite = 1 ORDER BY updated_at DESC')
  }

  cacheTracks(tracks) {
    if (!Array.isArray(tracks) || tracks.length === 0) return 0
    this.db.run('BEGIN TRANSACTION')
    try {
      for (const track of tracks) {
        if (track?.id) this.upsertTrack(track)
      }
      this.db.run('COMMIT')
      this.persist()
      return tracks.length
    } catch (error) {
      this.db.run('ROLLBACK')
      throw error
    }
  }

  listCachedTracks(limit = 60) {
    return this.all(
      `SELECT id, name, artists, album, cover, duration, updated_at
       FROM tracks
       WHERE name <> '' AND artists <> ''
       ORDER BY updated_at DESC
       LIMIT ?`,
      [Math.max(1, Math.min(200, Number(limit) || 60))],
    )
  }

  recordListening(session) {
    this.upsertTrack(session.track)
    this.db.run(
      `INSERT INTO listening_sessions
        (track_id, started_at, ended_at, played_seconds, context)
       VALUES (?, ?, ?, ?, ?)`,
      [
        Number(session.track.id),
        Number(session.startedAt),
        Number(session.endedAt),
        Number(session.playedSeconds),
        String(session.context ?? ''),
      ],
    )
    this.db.run(
      `INSERT INTO settings (key, value) VALUES ('last_played_track', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(session.track)],
    )
    this.persist()
    return true
  }

  getStats() {
    const totals = this.all(`
      SELECT
        COUNT(DISTINCT track_id) AS unique_tracks,
        COUNT(*) AS sessions,
        COALESCE(SUM(played_seconds), 0) AS seconds
      FROM listening_sessions
    `)[0]
    const topTracks = this.all(`
      SELECT t.id, t.name, t.artists, t.cover, COUNT(*) AS plays,
             SUM(s.played_seconds) AS seconds
      FROM listening_sessions s
      JOIN tracks t ON t.id = s.track_id
      GROUP BY t.id
      ORDER BY plays DESC, seconds DESC
      LIMIT 10
    `)
    const feedback = this.all(`
      SELECT
        COALESCE(SUM(feedback = 'helpful'), 0) AS helpful,
        COALESCE(SUM(feedback = 'not_for_me'), 0) AS not_for_me
      FROM ai_curations
    `)[0]
    const rejectedScenes = this.all(`
      SELECT scene, COUNT(*) AS count
      FROM ai_curations
      WHERE feedback = 'not_for_me'
      GROUP BY scene
    `)
    return { ...totals, topTracks, feedback, rejectedScenes }
  }

  getSetting(key) {
    const row = this.all('SELECT value FROM settings WHERE key = ?', [key])[0]
    return row?.value ?? null
  }

  setSetting(key, value) {
    this.run(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    )
    return true
  }

  exportToFile(targetPath) {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.writeFileSync(targetPath, Buffer.from(this.db.export()))
    return targetPath
  }

  close() {
    this.persist()
    this.db.close()
  }
}
