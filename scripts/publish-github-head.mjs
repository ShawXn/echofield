import { execFileSync } from 'node:child_process'

const repository = 'ShawXn/echofield'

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
  return credentials
    .split(/\r?\n/)
    .find((line) => line.startsWith('password='))
    ?.slice('password='.length)
}

const token = getToken()
if (!token) throw new Error('GitHub credential is not available')
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Echofield-Head-Publisher',
  'Content-Type': 'application/json',
}

async function api(method, pathname, body) {
  const response = await fetch(`https://api.github.com${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = response.status === 204 ? null : await response.json()
  if (!response.ok) {
    throw new Error(`${method} ${pathname} failed: ${response.status} ${payload?.message || ''}`)
  }
  return payload
}

function listTree(commit) {
  const raw = git(['ls-tree', '-r', '-z', commit])
  const entries = new Map()
  for (const item of raw.toString('utf8').split('\0').filter(Boolean)) {
    const tab = item.indexOf('\t')
    const [mode, type, sha] = item.slice(0, tab).split(' ')
    entries.set(item.slice(tab + 1), { mode, type, sha })
  }
  return entries
}

function metadata(commit) {
  const raw = git(['show', '-s', '--format=%an%x00%ae%x00%aI%x00%B', commit], {
    encoding: 'utf8',
  })
  const [name, email, date, ...message] = raw.split('\0')
  return {
    message: message.join('\0').trim(),
    author: { name, email, date },
    committer: { name, email, date },
  }
}

const localHead = git(['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const localParent = git(['rev-parse', 'HEAD^'], { encoding: 'utf8' }).trim()
const localFiles = listTree(localHead)
const localParentFiles = listTree(localParent)

const remoteRef = await api('GET', `/repos/${repository}/git/ref/heads/main`)
const remoteCommit = await api(
  'GET',
  `/repos/${repository}/git/commits/${remoteRef.object.sha}`,
)

const changed = [...localFiles.entries()].filter(([pathname, entry]) => {
  const parent = localParentFiles.get(pathname)
  return !parent || parent.sha !== entry.sha || parent.mode !== entry.mode
})
const deleted = [...localParentFiles.keys()].filter((pathname) => !localFiles.has(pathname))

const treeEntries = []
for (const [pathname, entry] of changed) {
  if (entry.type !== 'blob') continue
  const content = git(['show', `${localHead}:${pathname}`]).toString('base64')
  const blob = await api('POST', `/repos/${repository}/git/blobs`, {
    content,
    encoding: 'base64',
  })
  treeEntries.push({
    path: pathname,
    mode: entry.mode,
    type: 'blob',
    sha: blob.sha,
  })
}
for (const pathname of deleted) {
  treeEntries.push({ path: pathname, mode: '100644', type: 'blob', sha: null })
}

const tree = await api('POST', `/repos/${repository}/git/trees`, {
  base_tree: remoteCommit.tree.sha,
  tree: treeEntries,
})
const localMetadata = metadata(localHead)
const commit = await api('POST', `/repos/${repository}/git/commits`, {
  message: localMetadata.message,
  tree: tree.sha,
  parents: [remoteRef.object.sha],
  author: localMetadata.author,
  committer: localMetadata.committer,
})
const updated = await api('PATCH', `/repos/${repository}/git/refs/heads/main`, {
  sha: commit.sha,
  force: false,
})
console.log(`Published ${localHead.slice(0, 7)} as ${updated.object.sha.slice(0, 7)}`)
