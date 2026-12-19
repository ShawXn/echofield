$root = Split-Path -Parent $PSScriptRoot
$capture = Join-Path $root 'release\demo-capture'
$output = Join-Path $root 'deliverables'
$segmentDir = Join-Path $capture 'real-demo-segments'
New-Item -ItemType Directory -Path $segmentDir -Force | Out-Null

$ffmpeg = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -File -Filter ffmpeg.exe -ErrorAction Stop |
  Select-Object -First 1 -ExpandProperty FullName
$ffprobe = Join-Path (Split-Path -Parent $ffmpeg) 'ffprobe.exe'

$installerSource = Join-Path $capture 'installer-clean.mp4'
$appSource = Join-Path $capture 'app-clean.mp4'
$offlineSource = Join-Path $capture 'offline-clean.mp4'

$appFrame = 'crop=1920:984:0:30,pad=1920:1080:0:20:color=0x080B0F'
$installerFrame = 'crop=620:446:650:283,scale=1304:938:flags=lanczos,pad=1920:1080:308:20:color=0x080B0F'

# Real screen-recording edit decisions. Speeds only compress long loading states.
$clips = @(
  @{ Name = '01-install-choice'; Source = $installerSource; Frame = $installerFrame; Start = 10.4; Duration = 4.6; Speed = 1.0 },
  @{ Name = '02-install-location'; Source = $installerSource; Frame = $installerFrame; Start = 38.4; Duration = 4.0; Speed = 1.0 },
  @{ Name = '03-install-progress'; Source = $installerSource; Frame = $installerFrame; Start = 42.4; Duration = 12.9; Speed = 3.0 },
  @{ Name = '04-install-finish'; Source = $installerSource; Frame = $installerFrame; Start = 55.6; Duration = 6.0; Speed = 1.0 },
  @{ Name = '05-install-close'; Source = $installerSource; Frame = $installerFrame; Start = 82.0; Duration = 5.0; Speed = 1.0 },
  @{ Name = '06-app-entry'; Source = $appSource; Frame = $appFrame; Start = 10.0; Duration = 22.5; Speed = 1.0 },
  @{ Name = '07-generate-click'; Source = $appSource; Frame = $appFrame; Start = 46.7; Duration = 4.3; Speed = 1.0 },
  @{ Name = '08-generate-wait'; Source = $appSource; Frame = $appFrame; Start = 51.0; Duration = 26.0; Speed = 6.0 },
  @{ Name = '09-result-play'; Source = $appSource; Frame = $appFrame; Start = 77.0; Duration = 16.8; Speed = 1.0 },
  @{ Name = '10-player'; Source = $appSource; Frame = $appFrame; Start = 93.8; Duration = 9.7; Speed = 1.0 },
  @{ Name = '11-reopen-saved'; Source = $appSource; Frame = $appFrame; Start = 125.5; Duration = 10.3; Speed = 1.0 },
  @{ Name = '12-feedback-edit'; Source = $appSource; Frame = $appFrame; Start = 146.2; Duration = 21.0; Speed = 1.0 },
  @{ Name = '13-reorder-save'; Source = $appSource; Frame = $appFrame; Start = 511.5; Duration = 20.5; Speed = 1.0 },
  @{ Name = '14-restart-persist'; Source = $appSource; Frame = $appFrame; Start = 603.8; Duration = 15.0; Speed = 1.0 },
  @{ Name = '15-offline-input'; Source = $offlineSource; Frame = $appFrame; Start = 10.0; Duration = 6.0; Speed = 1.0 },
  @{ Name = '16-offline-wait'; Source = $offlineSource; Frame = $appFrame; Start = 16.0; Duration = 22.5; Speed = 6.0 },
  @{ Name = '17-offline-result'; Source = $offlineSource; Frame = $appFrame; Start = 38.5; Duration = 8.5; Speed = 1.0 }
)

$segments = @()
foreach ($clip in $clips) {
  $segment = Join-Path $segmentDir "$($clip.Name).mp4"
  $filter = "$($clip.Frame),setpts=(PTS-STARTPTS)/$($clip.Speed),fps=30,format=yuv420p"
  & $ffmpeg -y -hide_banner -loglevel error `
    -ss $clip.Start -t $clip.Duration -i $clip.Source `
    -vf $filter -an -r 30 -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p -g 60 $segment
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for clip $($clip.Name)" }
  $segments += $segment
}

$listPath = Join-Path $segmentDir 'segments.txt'
$segments | ForEach-Object { "file '$($_ -replace '\\','/')'" } | Set-Content -Encoding UTF8 $listPath
$visualMaster = Join-Path $segmentDir 'real-demo-no-text.mp4'
& $ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i $listPath -c copy $visualMaster
if ($LASTEXITCODE -ne 0) { throw 'ffmpeg concat failed' }

$chapters = @(
  @{ Start = 0.0; End = 23.9; Text = '01  真实安装' },
  @{ Start = 23.9; End = 91.833; Text = '02  AI 策展与播放' },
  @{ Start = 91.833; End = 133.333; Text = '03  反馈、编辑与保存' },
  @{ Start = 133.333; End = 148.133; Text = '04  重启持久化验证' },
  @{ Start = 148.133; End = 166.383; Text = '05  离线缓存回退' }
)

$cues = @(
  @{ Start = 0.25; End = 4.25; Text = '从全新的安装向导开始，选择仅为我安装。' },
  @{ Start = 4.75; End = 8.25; Text = '点击安装，程序写入桌面主程序与本地依赖。' },
  @{ Start = 8.75; End = 12.65; Text = '安装进度正在完成，请稍候。' },
  @{ Start = 13.05; End = 18.35; Text = '安装结束后，进入完成页面。' },
  @{ Start = 18.85; End = 23.45; Text = '取消自动启动，再点击完成结束安装。' },
  @{ Start = 24.10; End = 29.55; Text = '应用启动后，未登录状态也有明确引导。' },
  @{ Start = 30.00; End = 36.40; Text = '点击顶部 AI 策展，进入核心功能。' },
  @{ Start = 36.90; End = 42.35; Text = '选择专注场景，并补充选 8 首、安静但有一点节奏。' },
  @{ Start = 42.80; End = 46.00; Text = '默认使用本地模型，无需 API Key。' },
  @{ Start = 46.55; End = 50.25; Text = '点击生成，开始获取真实候选并缓存元数据。' },
  @{ Start = 50.90; End = 54.75; Text = '检索、歌词处理与本地分类正在执行。' },
  @{ Start = 55.20; End = 60.05; Text = '几秒后，8 首歌单生成完成。' },
  @{ Start = 60.35; End = 65.45; Text = '滚动查看歌曲、封面和每首歌的推荐理由。' },
  @{ Start = 65.85; End = 71.35; Text = '点击播放全部，歌单立即进入播放器。' },
  @{ Start = 72.00; End = 77.45; Text = '播放界面展示歌词、封面和底部控制栏。' },
  @{ Start = 77.85; End = 81.25; Text = '播放状态真实更新，说明队列已经生效。' },
  @{ Start = 81.80; End = 86.45; Text = '返回 AI 策展，歌单已经保存在本地列表。' },
  @{ Start = 86.85; End = 91.45; Text = '点击已保存歌单，可以再次打开完整详情。' },
  @{ Start = 92.05; End = 96.45; Text = '点击合适，反馈会写入 SQLite 数据库。' },
  @{ Start = 96.85; End = 102.05; Text = '打开编辑窗口，修改歌单名称和推荐理由。' },
  @{ Start = 102.35; End = 107.45; Text = '名称和理由修改后，页面会同步显示新内容。' },
  @{ Start = 107.85; End = 112.40; Text = '接下来调整曲序并保存。' },
  @{ Start = 113.05; End = 119.00; Text = '点击上移，把第二首歌调整到第一位。' },
  @{ Start = 119.35; End = 126.15; Text = '点击保存，主进程校验后以事务写回 SQLite。' },
  @{ Start = 126.55; End = 132.80; Text = '旧反馈被清除，歌单标题、顺序和理由同步更新。' },
  @{ Start = 133.55; End = 138.50; Text = '关闭并重新打开应用，再次点击 AI 策展。' },
  @{ Start = 138.85; End = 143.20; Text = '打开刚才的歌单，编辑结果全部保留。' },
  @{ Start = 143.55; End = 147.80; Text = '曲序、名称和理由均已持久化，形成完整闭环。' },
  @{ Start = 148.35; End = 153.80; Text = '下面模拟网易云接口不可用，并输入新的夜间场景。' },
  @{ Start = 154.30; End = 157.60; Text = '应用读取 SQLite 中已经缓存的候选歌曲。' },
  @{ Start = 158.00; End = 162.15; Text = '结果明确标注 LOCAL CACHE，不会卡死或丢失输入。' },
  @{ Start = 162.50; End = 165.95; Text = '五首场景歌单仍然成功保存，完成异常回退演示。' }
)

function Format-SrtTime([double]$seconds) {
  $ms = [int][Math]::Round($seconds * 1000)
  $h = [Math]::Floor($ms / 3600000)
  $ms -= $h * 3600000
  $m = [Math]::Floor($ms / 60000)
  $ms -= $m * 60000
  $s = [Math]::Floor($ms / 1000)
  $ms -= $s * 1000
  return ('{0:D2}:{1:D2}:{2:D2},{3:D3}' -f [int]$h, [int]$m, [int]$s, [int]$ms)
}

function Format-MinuteTime([double]$seconds) {
  $rounded = [int][Math]::Round($seconds)
  $hours = [Math]::Floor($rounded / 3600)
  $minutes = [Math]::Floor(($rounded % 3600) / 60)
  $secs = $rounded % 60
  if ($hours -gt 0) {
    return ('{0}:{1:D2}:{2:D2}' -f $hours, $minutes, $secs)
  }
  return ('{0}:{1:D2}' -f $minutes, $secs)
}

function Format-AssTime([double]$seconds) {
  $centiseconds = [int][Math]::Floor($seconds * 100)
  $h = [Math]::Floor($centiseconds / 360000)
  $centiseconds -= $h * 360000
  $m = [Math]::Floor($centiseconds / 6000)
  $centiseconds -= $m * 6000
  $s = [Math]::Floor($centiseconds / 100)
  $centiseconds -= $s * 100
  return ('{0}:{1:D2}:{2:D2}.{3:D2}' -f [int]$h, [int]$m, [int]$s, [int]$centiseconds)
}

$srtLines = New-Object System.Collections.Generic.List[string]
for ($index = 0; $index -lt $cues.Count; $index++) {
  $cue = $cues[$index]
  $srtLines.Add([string]($index + 1))
  $srtLines.Add("$(Format-SrtTime $cue.Start) --> $(Format-SrtTime $cue.End)")
  $srtLines.Add($cue.Text)
  $srtLines.Add('')
}
$srtPath = Join-Path $output 'Echofield_待配音字幕_v0.2.4.srt'
[System.IO.File]::WriteAllLines($srtPath, $srtLines, [System.Text.UTF8Encoding]::new($false))

$assPath = Join-Path $segmentDir 'real-demo.ass'
$assLines = @(
  '[Script Info]',
  'ScriptType: v4.00+',
  'PlayResX: 1920',
  'PlayResY: 1080',
  'WrapStyle: 2',
  'ScaledBorderAndShadow: yes',
  '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  'Style: Subtitle,Microsoft YaHei,34,&H00FFFFFF,&H000000FF,&H00131821,&HCC000000,0,0,0,0,100,100,0,0,3,12,0,2,100,100,25,1',
  'Style: Chapter,Microsoft YaHei,24,&H00C9B87F,&H000000FF,&H00131821,&HCC000000,1,0,0,0,100,100,0,0,3,9,0,3,40,44,29,1',
  '',
  '[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
)
foreach ($chapter in $chapters) {
  $assLines += "Dialogue: 1,$(Format-AssTime $chapter.Start),$(Format-AssTime $chapter.End),Chapter,,0,0,0,,{\fad(250,250)}$($chapter.Text)"
}
foreach ($cue in $cues) {
  $safeText = $cue.Text.Replace('\', '＼').Replace('{', '｛').Replace('}', '｝')
  $assLines += "Dialogue: 0,$(Format-AssTime $cue.Start),$(Format-AssTime $cue.End),Subtitle,,0,0,0,,$safeText"
}
[System.IO.File]::WriteAllLines($assPath, $assLines, [System.Text.UTF8Encoding]::new($false))

$final = Join-Path $output 'Echofield_待配音成片_字幕烧录_v0.2.4.mp4'
Push-Location $segmentDir
try {
  & $ffmpeg -y -hide_banner -loglevel error -i 'real-demo-no-text.mp4' `
    -vf "ass='real-demo.ass'" -map 0:v:0 -an `
    -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30 -g 60 `
    -metadata title='Echofield 0.2.4 Real Desktop Demo - Dubbing Master' -movflags +faststart $final
  if ($LASTEXITCODE -ne 0) { throw 'ffmpeg subtitle burn failed' }
} finally {
  Pop-Location
}

$guide = New-Object System.Collections.Generic.List[string]
$guide.Add('# Echofield 0.2.4 真机演示配音稿与时间轴')
$guide.Add('')
$guide.Add('这份成片来自真实 Electron 桌面操作录屏，包含鼠标移动、点击、加载、播放、反馈、编辑、重启恢复和离线回退。')
$guide.Add('')
$guide.Add('- 成片：`Echofield_待配音成片_字幕烧录_v0.2.4.mp4`')
$guide.Add('- 独立字幕：`Echofield_待配音字幕_v0.2.4.srt`')
$guide.Add('- 规格：1920×1080、30 fps、约 2 分 46 秒、H.264、无音轨')
$guide.Add('')
$guide.Add('## 章节时间轴')
$guide.Add('')
$guide.Add('| 章节 | 成片时间 | 内容 |')
$guide.Add('|---|---|---|')
foreach ($chapter in $chapters) {
  $guide.Add("| $($chapter.Text) | $(Format-MinuteTime $chapter.Start)-$(Format-MinuteTime $chapter.End) | 真实录屏画面 |")
}
$guide.Add('')
$guide.Add('## 逐句配音稿')
$guide.Add('')
$guide.Add('| 序号 | 字幕时间 | 配音文字 |')
$guide.Add('|---:|---|---|')
for ($index = 0; $index -lt $cues.Count; $index++) {
  $cue = $cues[$index]
  $guide.Add("| $($index + 1) | $(Format-SrtTime $cue.Start) - $(Format-SrtTime $cue.End) | $($cue.Text) |")
}
$guide.Add('')
$guide.Add('## 配音方法')
$guide.Add('')
$guide.Add('1. 先把成片静音播放一遍，用正常语速跟读；表格时间就是字幕出现时间。')
$guide.Add('2. 在剪映、Premiere、DaVinci Resolve 中保留视频轨，新建人声轨并从 `00:00` 录制；也可以在 Audacity 整段录完后导入。')
$guide.Add('3. 优先整段录完再修补，不要把每条字幕拆成独立音频。某句稍快或稍慢时，在该字幕时间内自然调整即可。')
$guide.Add('4. 安装和生成等待段已经压缩，配音仍按成片时间走；`LOCAL CACHE`、`SQLite` 和 `API Key` 用自然口语读。')
$guide.Add('5. 完成后导出 1920×1080、30 fps、H.264 + AAC 的 MP4，确认全片都有本人声音且总时长不超过 3 分钟。')
$guide.Add('')
$guide.Add('## 导出后检查')
$guide.Add('')
$guide.Add('- 文件名建议：`Echofield_正式演示视频_v0.2.4.mp4`')
$guide.Add('- 画面中能看到鼠标点击、真实加载、播放、反馈、编辑保存、重启保留和离线回退。')
$guide.Add('- 人声与字幕一致，无爆音、无削波、无明显长静音。')
$guide.Add('- 上传到可访问位置后，把链接补入作品说明第 6 节并重新导出 PDF。')
$guidePath = Join-Path $output '配音稿与时间轴_v0.2.4.md'
[System.IO.File]::WriteAllLines($guidePath, $guide, [System.Text.UTF8Encoding]::new($false))

Write-Output $final
Write-Output $srtPath
Write-Output $guidePath
