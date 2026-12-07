# Echofield · 声场

一个接入网易云音乐的沉浸式播放器，包含个人歌单中的 3D 专辑浏览、专辑详情、
全屏电影感歌词舞台和固定播放条。默认首页使用 Three.js 与 GSAP 展示可拖拽的
棱光扫描专辑架，同时保留网易云搜索、登录、推荐和在线播放能力。

![Echofield 桌面界面](refs/app-screenshot.png)

![网易云专辑详情页](refs/playlist-album-detail-final.png)

## 功能

| 模块 | 已实现 |
|---|---|
| 网易云音乐 | 独立搜索页、单曲/歌手/专辑结果、搜索历史、歌曲直链、歌词、每日推荐 |
| 个人歌单 | 分页读取完整歌单曲目，不限制专辑数量，并按所属专辑聚合 |
| 发现页 | 独立凹面封面轮播，展示每首推荐的封面、歌名与歌手 |
| 3D 专辑浏览 | 竖向实体专辑叠放，卡片封面来自每首歌的 `album.picUrl` |
| 专辑详情 | GSAP 过渡、大封面、双列曲目、固定播放条、真实曲目加载 |
| 登录 | 网易云 App 扫码登录、登录状态恢复、退出登录 |
| 音乐库 | 用户歌单、歌单详情、本地收藏 |
| 播放 | 播放/暂停、上一首/下一首、进度、音量、随机、列表循环、单曲循环 |
| 可视化 | 网易云 MV 背景、WebGL 粒子风场、3D 封面架、鼠标视差、封面取色 |
| 歌词 | LRC 解析、当前行高亮、平滑跟随 |
| 播放队列 | 来源队列、当前曲目标记、队列切换 |
| 系统集成 | Media Session、页面标题、键盘快捷键、全屏 |
| 响应式布局 | 1440×900 桌面与 390×844 手机视口验收通过 |

快捷键：`/` 搜索、`Space` 播放/暂停、`←/→` 前后 5 秒、`M` 静音、`Q` 播放队列。

## 快速开始

需要 Node.js 20+。

```bash
pnpm install

# 终端 1：本地网易云 API，监听 127.0.0.1:3000
pnpm api

# 终端 2：前端，通常监听 127.0.0.1:5173
pnpm dev
```

打开终端里显示的本地地址，点击推荐歌曲即可播放。右上角“登录”会生成网易云扫码登录二维码。

所有 `/api/*` 请求都由 Vite 代理到本地 `3000` 端口，因此登录 cookie 属于同源请求。
扫码登录态只保存在本机接口进程中。

### 公网多用户登录

公网部署不能直接共享本地 API 的网易云 Cookie。`server/session-api.mjs` 会为每个浏览器
分配独立的 HttpOnly 会话，并在扫码成功后把对应网易云 Cookie 保存在该会话中；后续账号、
歌单、播放和歌词请求都携带该用户自己的 Cookie。

本地内部 API 使用 `3002` 端口，公开会话网关使用 `3001`，公开前端使用 `Vite public` 模式：

```powershell
$env:PORT=3002
pnpm api

pnpm api:session
pnpm dev --mode public --host 127.0.0.1 --port 5174 --strictPort
```

默认打开的是“我的歌单”页面，并读取当前登录账号的个人歌单，
把歌单中的歌曲按专辑聚合为 3D 专辑架。切到任意专辑时，封面会先以灰度出现，
等待棱光从左向右扫描后才逐步恢复颜色，扫描过程不会自动播放音乐。
3D 卡片和详情页大封面使用歌曲所属专辑的 `album.picUrl`，不会使用歌单封面，
也不使用虚构封面或占位专辑。可通过顶部下拉框切换个人歌单。

## 网易云接入

音乐数据来自 [`@neteasecloudmusicapienhanced/api`](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced)。
`server/api.mjs` 负责启动服务，前端封装在 `src/api/ncm.ts`。

当前使用的接口：

- `/cloudsearch`：搜索歌曲
- `/song/url/v1`：获取音频直链
- `/mv/url`：获取歌曲对应 MV 的视频直链
- `/lyric/new`：获取 LRC 与逐字 YRC 歌词，缺失时回退 `/lyric`
- `/personalized/newsong`、`/recommend/songs`：推荐
- `/login/qr/key`、`/login/qr/create`、`/login/qr/check`：扫码登录
- `/user/account`、`/user/playlist`：账号与歌单
- `/playlist/detail`：歌单曲目
- `/logout`：退出登录

## 现实约束

1. 热门 VIP / 付费歌曲在未登录或非会员状态下，接口可能只返回试听片段。界面会显示试听标记。
2. 音频直链通常约 20 分钟过期。播放失败时会在当前位置自动重新取一次直链。
3. 本项目不包含任何“解灰”、换音源或绕过版权限制的逻辑。
4. 网易云接口依赖外部服务，本地 API 能启动但不代表所有歌曲都有播放权限。

## 技术结构

```text
server/api.mjs            本地网易云 API 服务
src/api/ncm.ts            网易云接口、数据归一化、二维码登录
src/audio/engine.ts       HTMLAudioElement + Web Audio 频谱/节拍分析
src/scene/visualizer.ts   Three.js 粒子风场与音频驱动的空间运动
src/lyrics/lrc.ts         LRC 解析与二分查位
src/utils/color.ts        封面主色提取
src/components/Icon.tsx   播放器图标
src/components/AlbumCarousel3D.tsx  Three.js 竖向实体专辑浏览
src/components/AlbumBrowser.tsx     个人歌单首页与 GSAP 元数据动画
src/components/AlbumDetail.tsx      专辑详情、真实曲目与双列布局
src/components/DiscoverPage.tsx     独立发现页与凹面歌曲封面轮播
src/components/SearchPage.tsx       独立搜索页、封面网格与歌手/专辑结果
src/ImmersiveApp.tsx      沉浸式界面、搜索、推荐、歌单、队列与播放状态
src/styles.css            桌面/移动端界面
scripts/scene-check.mjs   CDP 浏览器验收与截图
```

可视化把实时频段接入 WebGL 粒子风场，低音推动粒子上浮与镜头靠近。
歌曲在网易云存在 MV 时，声场会自动拉取并播放对应视频，叠加缓慢推拉、颗粒与指针视差；
无 MV 或视频不可用时回退到电影感风景背景。右下封面架使用 CSS 3D perspective、
景深分层和指针视差，歌词则按 LRC 行逐行淡入并渐进高亮。

歌词滚动与聚焦交互参考了以下开源项目：

- [Nora](https://github.com/Sandakan/Nora)（MIT）：全量歌词自动滚动、当前行放大与相邻行模糊。
- [LyricalStudio](https://github.com/arijit-debug/LyricalStudio)（MIT）：动态歌词舞台的当前行强调。
- [Apple Music-like Lyrics](https://github.com/amll-dev/applemusic-like-lyrics)（AGPL-3.0）：作为视觉目标参考，未直接引入其源码或依赖。

背景图片来自 Unsplash：

- `photo-1752608699480-5c05bacb8aa9`
- `photo-1470252649378-9c29740c9fa8`

## 验证

```bash
pnpm typecheck
pnpm build
```

浏览器验收脚本需要一个开启远程调试端口的 Chromium/Edge：

```bash
# 示例：另开一个无头 Edge，端口 9334
& 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' `
  --headless=new --remote-debugging-port=9334 `
  --user-data-dir=.edge-test --window-size=1440,900 http://127.0.0.1:5173/

$env:CDP_PORT='9334'
$env:VIEWPORT_WIDTH='1440'
$env:VIEWPORT_HEIGHT='900'
$env:SCREENSHOT_PATH='refs/app-screenshot.png'
node scripts/scene-check.mjs
```

脚本会检查 WebGL、画布尺寸、搜索框、播放器和控制台错误，并把截图写入指定路径。

## 免责声明

个人学习与作品集用途。本项目不是网易云音乐官方客户端，不提供绕过付费、
破解音质或重新分发音乐内容的能力。请使用自己的账号，并遵守平台用户协议。
