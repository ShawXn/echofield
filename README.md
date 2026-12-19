# Echofield 声场

Echofield 是一个 Windows 桌面音乐日记与 AI 场景歌单策展应用。用户用一句话描述当前场景，应用从网易云候选歌曲和本地缓存中筛选曲目。默认由本地机器学习模型完成场景分类、排序和推荐理由生成；用户也可以显式配置 DeepSeek，获得更强的中文语义理解。结果会保存为可播放、可编辑、可反馈的本地歌单。

当前版本交付的是 Electron 桌面安装程序，不是网页快照。SQLite、AI 分类、候选缓存、反馈记录、系统通知和本地数据导出都在桌面主进程内完成。

![AI 场景策展界面](refs/curator-result-024.png)

## 核心闭环

1. 用户输入“通勤、专注、睡前、运动”等具体场景。
2. 应用获取候选歌曲，并先把候选元数据写入本地缓存。
3. 默认由本地朴素贝叶斯分类器结合歌名、歌手、专辑、歌词摘录和收听历史判断场景；配置 Key 后由 DeepSeek 在真实候选集合内策展，调用失败则自动回退本地模型。
4. 模型输出严格 JSON，包括歌曲 ID、播放顺序、推荐理由和置信度，结果长度遵守用户指定数量或按匹配质量决定。
5. 主进程逐首校验歌曲 ID、重复项、顺序和理由，再把统一后的结果写入 SQLite。
6. 用户可以播放、编辑、导出或删除歌单，并标记“合适”或“不合适”；编辑支持改名、修改理由、调整曲序和移除单曲。
7. 反馈会写入数据库，并影响默认本地模型下一次同场景策展的置信度；手工编辑后旧反馈会自动清除。

去掉 AI 后，应用只剩普通搜索与播放；按场景筛选、排序和解释推荐理由的主流程不再成立。

## 功能模块

| 模块 | 功能 |
|---|---|
| AI 场景策展 | 自然语言场景输入、本地文本分类、可选 DeepSeek、歌词上下文、历史加权、严格 JSON 输出、歌曲 ID 回验 |
| 本地音乐库 | SQLite 候选缓存、AI 歌单增删改查、播放顺序、推荐理由、收藏、收听历史、反馈、设置 |
| 音乐播放器 | 网易云搜索、每日推荐、歌曲播放、进度、音量、随机、循环、播放队列 |
| 沉浸式界面 | Three.js 3D 专辑架、GSAP 过渡、MV 背景、Web Audio 频谱、歌词舞台 |
| 桌面能力 | Windows 安装包、独立会话、系统通知、JSON 歌单导出、数据库导出、打开本地数据目录 |
| 异常与回退 | 接口失败提示、候选不足提示、本地缓存离线策展、播放失败重试、空状态和加载状态 |

## 安装

安装文件：

```text
release/Echofield Setup 0.2.4.exe
```

支持 Windows 10/11 x64。双击安装程序，选择当前用户或所有用户，按向导完成安装。安装后可从桌面快捷方式或开始菜单启动 Echofield。

当前安装包没有商业代码签名证书。Windows SmartScreen 可能显示“未知发布者”，此时需要选择“更多信息”后再确认运行。这是签名限制，不是应用启动失败。

## 使用

1. 进入“AI 策展”。
2. 输入一个完整场景，或点击预设示例。
3. 等待候选获取和本地分析完成。
4. 播放歌单，标记“合适”或“不合适”，或点击“编辑”修改名称、理由、顺序和曲目。
5. 在右侧“本地 AI 歌单”中再次打开、编辑或删除已保存结果。

首次联网生成歌单后，候选歌曲会缓存在本地。如果后续接口暂时不可用，AI 策展会标注 `LOCAL CACHE` 并继续使用缓存候选完成分类和排序；在线播放仍需要网易云接口和网络。

## 本地数据

数据库默认位于：

```text
%APPDATA%\echofield\echofield.sqlite
```

主要表结构：

| 表 | 用途 |
|---|---|
| `tracks` | 歌曲元数据、封面、时长和收藏状态 |
| `playlists` | AI 歌单基本信息 |
| `playlist_items` | 歌单曲目、顺序和推荐理由 |
| `listening_sessions` | 播放开始、结束、时长和场景 |
| `ai_curations` | 查询、场景、模型、置信度和用户反馈 |
| `settings` | 最近播放、界面、模型与加密后的 DeepSeek Key |

应用内置“导出数据库”和“打开本地数据目录”能力，便于检查持久化结果。

## AI 设计

默认模型为 `local-naive-bayes-v1`，使用 `natural` 库在本地训练场景分类器。输入上下文包括用户场景描述、歌名、歌手、专辑、歌词摘录和最近常听歌曲。用户在“模型设置”中提交 DeepSeek API Key 后，应用会先在线验证 Key，再通过系统安全存储加密保存在本机，之后可选用 `deepseek-chat` 或 `deepseek-reasoner`。未配置 Key 时不会把场景或候选歌曲发送给第三方模型。

DeepSeek 路径把系统角色、候选边界、曲目数量和理由要求写入提示词，并以结构化 JSON 提供场景与候选上下文；模型只输出 JSON。两条路径都会经过主进程校验：

- 歌曲 ID 必须存在于本次候选集合，且不能重复。
- 本地模型的 `position` 必须从 1 连续递增；DeepSeek 结果按返回顺序归一化。
- 每首歌必须包含至少 4 个字符的推荐理由。
- 曲目数遵守用户明确数量，默认按匹配质量在 4 到 15 首内选择。
- DeepSeek 请求失败或 JSON 非法时自动回退本地模型，并在界面标注 `LOCAL FALLBACK`。

这套契约让未来替换为本地小语言模型或云端模型时，业务层仍能拒绝幻觉歌曲 ID 和无效顺序。

## 开发与构建

环境要求：Node.js 22+、pnpm 11+、Windows 10/11。

```powershell
pnpm install
pnpm dev
```

桌面调试：

```powershell
pnpm desktop:run
```

生成 Windows 安装包：

```powershell
pnpm desktop:package
```

应用图标由以下脚本生成：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/create-icon.ps1
```

## 验证

```powershell
pnpm test
pnpm check
```

`pnpm test` 会验证本地 AI JSON 契约、DeepSeek 提示词与输出契约、真实候选 ID、可变曲目数、SQLite 表结构与歌单 CRUD、编辑后的持久化、反馈读写，以及扫码 `803` 后的 Cookie 捕获和进程重启恢复。`pnpm check` 会执行 TypeScript 检查和 Vite 生产构建。

已完成的桌面验收：

- 开发态 Electron 启动，WebGL 画布正常。
- 0.2.4 安装包构建成功，图标和 NSIS 向导正常。
- `win-unpacked` 版本启动，内置 API、SQLite 和 AI 策展可运行。
- 静默安装到独立目录后，安装版可再次启动并生成 AI 歌单。
- 扫码会话使用持久化桌面会话 ID，登录 Cookie 不再因每次请求重新随机而丢失。
- 模拟网易云搜索、推荐和歌词接口失败时，`LOCAL CACHE` 回退成功。
- 浏览器控制台无异常，主进程无 `EPIPE` 崩溃。

![本地缓存回退](refs/curator-offline-cache-check.png)

## 技术结构

```text
electron/main.mjs          Electron 主进程、IPC、窗口、通知、导出
electron/database.mjs      SQLite 建表、迁移、缓存、歌单、反馈、统计
electron/ai-curator.mjs    本地场景分类、排序、严格 JSON 生成与 ID 校验
electron/deepseek-curator.mjs DeepSeek 提示词、结果解析、数量限制与候选回验
electron/preload.mjs       受控原生 API 桥
server/api.mjs             内置网易云 API
server/session-api.mjs     独立会话与 Cookie 持久化
server/desktop-server.mjs  安装版静态资源和 API 代理
src/components/AiCuratorPage.tsx  AI 策展主界面
src/ImmersiveApp.tsx       播放器主流程和导航
src/audio/engine.ts        HTMLAudioElement 与 Web Audio
src/scene/visualizer.ts    Three.js 粒子风场
scripts/ai-curator-check.mjs      AI 契约测试
scripts/database-check.mjs        SQLite 持久化测试
scripts/session-api-check.mjs     扫码 Cookie 与会话恢复测试
```

## 提交材料

- 作品说明 Word/PDF：`deliverables/Echofield_作品说明文档_v0.2.4.docx` 与同名 PDF。
- AI 使用说明：`deliverables/AI使用说明.md`。
- 真实录屏待配音成片：`deliverables/Echofield_待配音成片_字幕烧录_v0.2.4.mp4`。
- 真实录屏字幕与逐句配音稿：`deliverables/Echofield_待配音字幕_v0.2.4.srt`、`deliverables/配音稿与时间轴_v0.2.4.md`。
- 本人从头真机录屏备选脚本：`deliverables/演示视频录制脚本.md`。
- 提交清单：`deliverables/提交清单.md`。

## 已知限制

1. 歌曲搜索、推荐、歌词和在线播放依赖网易云接口；断网时只能完成缓存策展，不能在线播放。
2. 热门 VIP、付费或版权受限歌曲仍受网易云账号权限限制，应用不包含解灰或绕过限制逻辑。
3. 音频直链会过期，播放器会在失败时自动尝试刷新一次。
4. 安装包未配置商业代码签名证书。
5. 本地模型是轻量文本分类器，擅长明确的场景表达，对隐喻和极短输入仍有误判可能；DeepSeek 是可选增强，需要用户自备有效 API Key。

## 项目声明

本项目用于课程个人标志性成果与个人作品集展示，不是网易云音乐官方客户端。界面与代码由本人独立维护，使用 AI 编程工具辅助实现和检查的内容已在作品说明文档和 AI 使用说明中记录。
