# Changelog

## 0.2.4

- Add local AI playlist editing: rename, revise recommendation reasons, reorder tracks, and remove tracks.
- Validate playlist edits in the desktop main process and persist them atomically in SQLite.
- Clear outdated curation feedback after manual edits and cover edit/persistence behavior in database tests.
- Refresh the submission report, recording script, checklist, and installer around the complete CRUD loop.

## 0.2.3

- Pause the ambient WebGL scene on AI, search, and side-panel views.
- Render the particle scene at 30 fps with fewer particles, ribbons, and a lower DPR cap.
- Disable expensive backdrop blur on the AI curator surfaces and pause background haze animation.
- Redact Netease cookies from desktop service logs.

## 0.2.2

- Validate DeepSeek API keys against the model endpoint before saving them.
- Replace raw HTTP 401 responses with a clear invalid-key message.
- Label saved credentials as stored rather than claiming a successful connection.

## 0.2.1

- Make the local fallback playlist length variable instead of always returning 12 tracks.
- Honor explicit Arabic or Chinese track counts in both DeepSeek and local curation.

## 0.2.0

- Add optional DeepSeek song curation with secure local API-key storage.
- Validate DeepSeek output against real candidate IDs and allow variable playlist length.
- Respect explicit track counts and remove the fixed 12-track result.
- Add DeepSeek model settings, failure fallback, and larger AI curator controls.

## 0.1.5

- Detect the desktop public IP once at startup and pin Netease requests to the same network identity.
- Disable random or placeholder IP headers that caused `登录环境异常`.
- Show the running application version in the desktop status bar.

## 0.1.4

- Keep the QR polling effect alive when the state changes from waiting to scanned.
- Prevent the immediate duplicate check that previously caused a `400` response right after `802`.

## 0.1.3

- Preserve the scanned state when the QR service briefly returns a transient error.
- Slow QR polling and retry transient failures instead of immediately reverting to the waiting state.
- Expire a scanned-but-unconfirmed login after 45 seconds with a clear regeneration message.

## 0.1.2

- Accept QR success codes as numbers or strings and nested API responses.
- Extract Netease login cookies from both the response body and `Set-Cookie` headers.
- Retry account loading after QR authorization.
- Add an explicit “scanned, confirm on phone” overlay and non-sensitive auth diagnostics.

## 0.1.1

- Fix desktop QR login sessions being replaced on each request.
- Persist the desktop session ID so Netease login survives app restarts.
- Add a session API test covering QR cookie capture, account refresh, and restart restoration.

## 0.1.0

- Add Electron desktop shell, Windows installer, SQLite persistence, local AI curation, feedback, candidate cache, and offline cache fallback.
