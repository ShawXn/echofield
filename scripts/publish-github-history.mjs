import { execFileSync } from 'node:child_process'

const repository = 'ShawXn/echofield'
const snapshots = [
  '3469e39',
  '981deed',
  'fc01943',
  'c844420',
  'cd6910d',
]

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: process.cwd(),
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  })
}

function getToken() {
  const credentials = git(['credential', 'fill'], {
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
  })
  const password = credentials
    .split(/\r?\n/)
    .find((line) => line.startsWith('password='))
    ?.slice('password='.length)
  if (!password) throw new Error('GitHub credential is not available')
  return password
}

const token = getToken()
const apiHeaders = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Echofield-History-Publisher',
  'Content-Type': 'application/json',
}

async function api(method, pathname, body, attempts = 5) {
  let lastError
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(`https://api.github.com${pathname}`, {
        method,
        headers: apiHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const payload = response.status === 204 ? null : await response.json()
      if (!response.ok) {
        const error = new Error(
          `${method} ${pathname} failed: ${response.status} ${payload?.message || ''}`,
        )
        error.status = response.status
        throw error
      }
      return payload
    } catch (error) {
      lastError = error
      if (error.status && error.status < 500 && error.status !== 429) throw error
      await new Promise((resolve) => setTimeout(resolve, attempt * 800))
    }
  }
  throw lastError
}

function commitMetadata(commit) {
  const raw = git(
    ['show', '-s', '--format=%an%x00%ae%x00%aI%x00%B', commit],
    { encoding: 'utf8' },
  )
  const [name, email, date, ...messageParts] = raw.split('\0')
  return {
    author: { name, email, date },
    committer: { name, email, date },
    message: messageParts.join('\0').trim(),
  }
}

function listTree(commit) {
  const raw = git(['ls-tree', '-r', '-z', commit])
  const entries = new Map()
  for (const item of raw.toString('utf8').split('\0').filter(Boolean)) {
    const tab = item.indexOf('\t')
    const [mode, type, sha] = item.slice(0, tab).split(' ')
    const path = item.slice(tab + 1)
    entries.set(path, { mode, type, sha })
  }
  return entries
}

function readBlob(commit, path) {
  return git(['show', `${commit}:${path}`])
}

async function uploadBlob(commit, path) {
  const content = readBlob(commit, path).toString('base64')
  const blob = await api('POST', `/repos/${repository}/git/blobs`, {
    content,
    encoding: 'base64',
  })
  return blob.sha
}

async function mapConcurrent(items, concurrency, worker) {
  const results = new Map()
  let index = 0
  async function run() {
    while (index < items.length) {
      const current = index++
      const [key, value] = items[current]
      results.set(key, await worker(key, value))
    }
  }
  await Promise.all(Array.from({ length: concurrency }, run))
  return results
}

let existingHead = null
try {
  existingHead = await api('GET', `/repos/${repository}/git/ref/heads/main`)
} catch (error) {
  if (error.status !== 404 && error.status !== 409) throw error
}
let remoteBaseTreeSha = ''
let parentCommit = ''
if (existingHead?.object?.sha) {
  const commits = await api('GET', `/repos/${repository}/commits?per_page=2`)
  if (commits.length !== 1 || !commits[0].commit.message.startsWith('Initialize repository')) {
    throw new Error('Remote main is not the expected empty bootstrap repository')
  }
  const existingCommit = await api(
    'GET',
    `/repos/${repository}/git/commits/${existingHead.object.sha}`,
  )
  parentCommit = existingCommit.sha
  remoteBaseTreeSha = existingCommit.tree.sha
}

let previousTree = null
let previousTreeSha = ''
for (let index = 0; index < snapshots.length; index++) {
  const snapshot = snapshots[index]
  const files = listTree(snapshot)
  const changed = [...files.entries()].filter(([path, entry]) => {
    const previous = previousTree?.get(path)
    return !previous || previous.sha !== entry.sha || previous.mode !== entry.mode
  })
  const deleted = previousTree
    ? [...previousTree.keys()].filter((path) => !files.has(path))
    : []

  console.log(
    `Publishing ${snapshot.slice(0, 7)}: ${changed.length} changed, ${deleted.length} deleted`,
  )
  const uploaded = await mapConcurrent(changed, 4, async (path, entry) => {
    if (entry.type !== 'blob') throw new Error(`Unsupported tree entry: ${entry.type}`)
    return uploadBlob(snapshot, path)
  })
  const treeEntries = []
  for (const [path, entry] of changed) {
    treeEntries.push({
      path,
      mode: entry.mode,
      type: 'blob',
      sha: uploaded.get(path),
    })
  }
  for (const path of deleted) {
    treeEntries.push({ path, mode: '100644', type: 'blob', sha: null })
  }

  const treeBody = { tree: treeEntries }
  if (previousTree) treeBody.base_tree = previousTreeSha
  else if (remoteBaseTreeSha) treeBody.base_tree = remoteBaseTreeSha
  const tree = await api('POST', `/repos/${repository}/git/trees`, treeBody)
  const metadata = commitMetadata(snapshot)
  const commit = await api('POST', `/repos/${repository}/git/commits`, {
    message: metadata.message,
    tree: tree.sha,
    parents: parentCommit ? [parentCommit] : [],
    author: metadata.author,
    committer: metadata.committer,
  })

  parentCommit = commit.sha
  previousTree = files
  previousTreeSha = tree.sha
  console.log(`Created commit ${commit.sha.slice(0, 7)}`)
}

const ref = existingHead
  ? await api('PATCH', `/repos/${repository}/git/refs/heads/main`, {
      sha: parentCommit,
      force: false,
    })
  : await api('POST', `/repos/${repository}/git/refs`, {
      ref: 'refs/heads/main',
      sha: parentCommit,
    })
console.log(`Published https://github.com/${repository}/tree/main (${ref.object.sha.slice(0, 7)})`)
