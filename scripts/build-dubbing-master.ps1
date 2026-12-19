Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root 'deliverables'
$work = Join-Path $output 'video-dubbing'
New-Item -ItemType Directory -Path $work -Force | Out-Null

$ffmpeg = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -File -Filter ffmpeg.exe -ErrorAction Stop |
  Select-Object -First 1 -ExpandProperty FullName

$headerFont = New-Object System.Drawing.Font 'Microsoft YaHei', 18
$smallFont = New-Object System.Drawing.Font 'Microsoft YaHei', 20
$captionFont = New-Object System.Drawing.Font 'Microsoft YaHei', 26
$titleFont = New-Object System.Drawing.Font 'Microsoft YaHei', 42, ([System.Drawing.FontStyle]::Bold)
$coverTitleFont = New-Object System.Drawing.Font 'Microsoft YaHei', 76, ([System.Drawing.FontStyle]::Bold)
$coverSubtitleFont = New-Object System.Drawing.Font 'Microsoft YaHei', 31

# Durations total 175 seconds. Cue durations are allocated by character count.
$scenes = @(
  @{
    Title = 'Echofield 声场'
    Caption = 'AI 音乐日记与场景歌单策展桌面应用'
    Duration = 10
    Cover = $true
    Image = Join-Path $root 'build\icon.png'
    Cues = @(
      'Echofield 声场把一句场景描述，转化为',
      '可保存、可播放、可编辑、可反馈的本地 AI 歌单。'
    )
  },
  @{
    Title = '01 安装'
    Caption = 'Windows 安装向导，选择当前用户即可完成安装'
    Duration = 21
    Image = Join-Path $root 'refs\installer-window-024.png'
    Cues = @(
      '演示从安装开始。选择当前用户，完成安装向导。',
      '安装包内置桌面主进程、SQLite、本地 AI',
      '以及网易云本地接口，不依赖网页隧道。'
    )
  },
  @{
    Title = '02 主界面'
    Caption = '我的歌单、发现、搜索、AI 策展与固定播放器'
    Duration = 15
    Image = Join-Path $root 'refs\login-fix-package-check.png'
    Cues = @(
      '主窗口提供音乐发现、搜索、AI 策展和固定播放器。',
      '未登录或列表为空时都有明确引导。',
      '登录会话可在应用重启后保留。'
    )
  },
  @{
    Title = '03 场景输入'
    Caption = '用一句自然语言描述活动、情绪、节奏和数量'
    Duration = 19
    Image = Join-Path $root 'refs\curator-main-024.png'
    Cues = @(
      '用户可以直接描述活动、情绪、节奏和数量。',
      '默认本地模型无需 Key，配置 DeepSeek',
      '后可增强复杂语义理解。',
      '只有主动启用，才会发送场景和候选上下文。'
    )
  },
  @{
    Title = '04 AI 生成'
    Caption = '候选缓存、本地分类、排序和严格 JSON 校验'
    Duration = 19
    Image = Join-Path $root 'refs\curator-result-024.png'
    Cues = @(
      '应用先获取并缓存真实候选，再输出歌曲编号、',
      '顺序、理由和置信度。',
      '程序逐首校验候选编号、重复项、顺序和理由。',
      '只有全部合法，才会写入 SQLite。'
    )
  },
  @{
    Title = '05 播放、反馈与编辑'
    Caption = '本地歌单支持改名、修改理由、调整曲序和移除单曲'
    Duration = 36
    Image = Join-Path $root 'refs\curator-editor-check.png'
    Cues = @(
      '结果可以直接播放、反馈、导出或删除。',
      '编辑窗口支持改名、修改理由、',
      '调整顺序和移除单曲。',
      '保存时以事务写入 SQLite，旧反馈会清除。',
      '重启应用后，修改仍然保留，',
      '形成完整的新增、读取、修改、删除闭环。'
    )
  },
  @{
    Title = '06 异常回退'
    Caption = '接口失败时使用本地缓存，模型失败时切回本地模型'
    Duration = 23
    Image = Join-Path $root 'refs\curator-offline-cache-check.png'
    Cues = @(
      '这里主动关闭网络，应用会读取本地缓存继续策展。',
      '结果明确标注 LOCAL CACHE，不会卡死或丢失输入。',
      '如果 DeepSeek 失败，也会切换到本地模型并说明原因。'
    )
  },
  @{
    Title = '07 工程与数据'
    Caption = 'SQLite 6 张业务表，自动化测试覆盖核心契约'
    Duration = 19
    Image = Join-Path $root 'deliverables\assets\architecture.png'
    Cues = @(
      '本地数据库包含歌曲、歌单、曲目、收听记录、',
      'AI 结果和设置六张业务表。',
      '自动化测试覆盖两类 AI 契约、Key 校验、',
      'CRUD 持久化和扫码恢复。',
      'Git 历史保留了十二轮依据明确的迭代。'
    )
  },
  @{
    Title = '08 交付说明'
    Caption = '安装包、源码、作品说明与自动化测试'
    Duration = 13
    Closing = $true
    Image = $null
    Cues = @(
      '安装包未商业签名，在线播放受网易云权限约束。',
      'DeepSeek 需要自备 Key。',
      '以上是 Echofield 的完整闭环演示。'
    )
  }
)

function Get-WrappedLines(
  [System.Drawing.Graphics]$graphics,
  [string]$text,
  [System.Drawing.Font]$font,
  [float]$maxWidth
) {
  $lines = New-Object System.Collections.Generic.List[string]
  $current = ''
  foreach ($char in $text.ToCharArray()) {
    $candidate = $current + $char
    if ($graphics.MeasureString($candidate, $font).Width -gt $maxWidth -and $current.Length -gt 0) {
      $lines.Add($current)
      $current = [string]$char
    } else {
      $current = $candidate
    }
  }
  if ($current) { $lines.Add($current) }
  return $lines
}

function Draw-CenteredImage(
  [System.Drawing.Graphics]$graphics,
  [System.Drawing.Image]$image,
  [System.Drawing.RectangleF]$area
) {
  $scale = [Math]::Min($area.Width / $image.Width, $area.Height / $image.Height)
  $width = $image.Width * $scale
  $height = $image.Height * $scale
  $x = $area.X + (($area.Width - $width) / 2)
  $y = $area.Y + (($area.Height - $height) / 2)
  $graphics.DrawImage($image, [System.Drawing.RectangleF]::new($x, $y, $width, $height))
}

function New-Slide($scene, [int]$index) {
  $bitmap = New-Object System.Drawing.Bitmap 1920, 1080
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.Clear([System.Drawing.Color]::FromArgb(255, 8, 11, 15))

  $accentBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 217, 171, 85))
  $cyanBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 127, 184, 201))
  $whiteBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 246, 245, 240))
  $grayBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 170, 176, 184))
  $mutedBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 116, 124, 134))
  $panelBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 13, 18, 25))
  $linePen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(255, 39, 48, 59), 1)

  $graphics.DrawString('ECHOFIELD 0.2.4  /  DEMO', $headerFont, $mutedBrush, 64, 34)
  $graphics.DrawString(('{0:D2} / {1:D2}' -f ($index + 1), $scenes.Count), $headerFont, $mutedBrush, 1715, 34)
  $graphics.FillEllipse($accentBrush, 50, 88, 10, 10)
  $graphics.DrawLine($linePen, 64, 928, 1856, 928)

  if ($scene.Cover) {
    $icon = [System.Drawing.Image]::FromFile($scene.Image)
    Draw-CenteredImage $graphics $icon ([System.Drawing.RectangleF]::new(825, 135, 270, 270))
    $icon.Dispose()
    $titleSize = $graphics.MeasureString($scene.Title, $coverTitleFont)
    $graphics.DrawString($scene.Title, $coverTitleFont, $whiteBrush, (1920 - $titleSize.Width) / 2, 455)
    $subtitleSize = $graphics.MeasureString($scene.Caption, $coverSubtitleFont)
    $graphics.DrawString($scene.Caption, $coverSubtitleFont, $grayBrush, (1920 - $subtitleSize.Width) / 2, 574)
    $ruleWidth = 180
    $cyanPen = [System.Drawing.Pen]::new($cyanBrush.Color, 3)
    $graphics.DrawLine($cyanPen, (960 - $ruleWidth / 2), 660, (960 + $ruleWidth / 2), 660)
    $cyanPen.Dispose()
  } elseif ($scene.Closing) {
    $titleSize = $graphics.MeasureString($scene.Title, $coverTitleFont)
    $graphics.DrawString($scene.Title, $coverTitleFont, $whiteBrush, (1920 - $titleSize.Width) / 2, 185)
    $repo = 'github.com/ShawXn/echofield'
    $repoSize = $graphics.MeasureString($repo, $coverSubtitleFont)
    $graphics.DrawString($repo, $coverSubtitleFont, $accentBrush, (1920 - $repoSize.Width) / 2, 330)
    $details = @(
      '安装包：release / Echofield Setup 0.2.4.exe',
      '数据库：SQLite，6 张业务表，支持歌单编辑',
      '验证：AI、DeepSeek、CRUD、会话测试均通过',
      '限制：未商业签名；在线播放受账号权限约束'
    )
    $y = 430
    foreach ($line in $details) {
      $lineSize = $graphics.MeasureString($line, $captionFont)
      $graphics.DrawString($line, $captionFont, $grayBrush, (1920 - $lineSize.Width) / 2, $y)
      $y += 58
    }
  } else {
    $graphics.FillRectangle($panelBrush, 140, 66, 1640, 730)
    $image = [System.Drawing.Image]::FromFile($scene.Image)
    Draw-CenteredImage $graphics $image ([System.Drawing.RectangleF]::new(160, 80, 1600, 702))
    $image.Dispose()
    $graphics.DrawString($scene.Title, $titleFont, $whiteBrush, 64, 808)
    $captionLines = Get-WrappedLines $graphics $scene.Caption $captionFont 1720
    $y = 874
    foreach ($line in $captionLines) {
      $graphics.DrawString($line, $captionFont, $grayBrush, 64, $y)
      $y += 34
    }
  }

  $path = Join-Path $work ('slide-{0:D2}.png' -f ($index + 1))
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
  foreach ($resource in @($accentBrush, $cyanBrush, $whiteBrush, $grayBrush, $mutedBrush, $panelBrush, $linePen)) {
    $resource.Dispose()
  }
  return $path
}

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
$assEvents = New-Object System.Collections.Generic.List[string]
$sceneStart = 0.0
$cueNumber = 0
$timeline = @()

for ($sceneIndex = 0; $sceneIndex -lt $scenes.Count; $sceneIndex++) {
  $scene = $scenes[$sceneIndex]
  $totalWeight = 0
  foreach ($cue in $scene.Cues) {
    $totalWeight += [Math]::Max(6, $cue.Length)
  }

  $cumulativeWeight = 0
  for ($cueIndex = 0; $cueIndex -lt $scene.Cues.Count; $cueIndex++) {
    $cue = $scene.Cues[$cueIndex]
    $cueWeight = [Math]::Max(6, $cue.Length)
    $cueStart = $sceneStart
    if ($cumulativeWeight -gt 0) {
      $cueStart = $sceneStart + $scene.Duration * ($cumulativeWeight / $totalWeight)
    }
    $cumulativeWeight += $cueWeight
    $cueEnd = $sceneStart + $scene.Duration * ($cumulativeWeight / $totalWeight)
    if ($cueIndex -eq $scene.Cues.Count - 1) {
      $cueEnd = $sceneStart + $scene.Duration
    }

    $cueNumber += 1
    $srtLines.Add([string]$cueNumber)
    $srtLines.Add("$(Format-SrtTime $cueStart) --> $(Format-SrtTime $cueEnd)")
    $srtLines.Add($cue)
    $srtLines.Add('')
    $safeCue = $cue.Replace('\', '＼').Replace('{', '｛').Replace('}', '｝')
    $assEvents.Add("Dialogue: 0,$(Format-AssTime $cueStart),$(Format-AssTime $cueEnd),Default,,0,0,0,,$safeCue")
  }

  $timeline += [pscustomobject]@{
    Shot = $sceneIndex + 1
    Title = $scene.Title
    Start = $sceneStart
    End = $sceneStart + $scene.Duration
    Duration = $scene.Duration
    Cues = $scene.Cues
  }
  $sceneStart += $scene.Duration
}

$srtPath = Join-Path $output 'Echofield_待配音字幕_v0.2.4.srt'
[System.IO.File]::WriteAllLines($srtPath, $srtLines, [System.Text.UTF8Encoding]::new($false))

$assPath = Join-Path $work 'Echofield_dubbing.ass'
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
  'Style: Default,Microsoft YaHei,36,&H00FFFFFF,&H000000FF,&H00131821,&HCC000000,0,0,0,0,100,100,0,0,3,14,0,2,120,120,30,1',
  '',
  '[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
)
$assLines += $assEvents
[System.IO.File]::WriteAllLines($assPath, $assLines, [System.Text.UTF8Encoding]::new($false))

$segments = @()
for ($index = 0; $index -lt $scenes.Count; $index++) {
  $scene = $scenes[$index]
  $slide = New-Slide $scene $index
  $duration = [double]$scene.Duration
  $segment = Join-Path $work ('segment-{0:D2}.mp4' -f ($index + 1))
  & $ffmpeg -y -hide_banner -loglevel error -loop 1 -framerate 30 -i $slide `
    -t $duration -vf 'scale=1920:1080:flags=lanczos,format=yuv420p' -r 30 `
    -c:v libx264 -preset veryfast -tune stillimage -crf 18 -g 60 -an $segment
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for scene $($index + 1)" }
  $segments += $segment
}

$list = Join-Path $work 'segments.txt'
$segments | ForEach-Object { "file '$($_ -replace '\\','/')'" } | Set-Content -Encoding UTF8 $list
$silentVideo = Join-Path $work 'dubbing-no-subtitles.mp4'
& $ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i $list -c copy $silentVideo
if ($LASTEXITCODE -ne 0) { throw 'ffmpeg concat failed' }

$final = Join-Path $output 'Echofield_待配音成片_字幕烧录_v0.2.4.mp4'
Push-Location $work
try {
  & $ffmpeg -y -hide_banner -loglevel error -i 'dubbing-no-subtitles.mp4' `
    -vf "ass='Echofield_dubbing.ass'" -map 0:v:0 -an `
    -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30 -g 60 `
    -metadata title='Echofield 0.2.4 Dubbing Master' -movflags +faststart $final
  if ($LASTEXITCODE -ne 0) { throw 'ffmpeg subtitle burn failed' }
} finally {
  Pop-Location
}

$timelinePath = Join-Path $work 'timeline.json'
$timeline | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 $timelinePath

foreach ($font in @($headerFont, $smallFont, $captionFont, $titleFont, $coverTitleFont, $coverSubtitleFont)) {
  $font.Dispose()
}

Write-Output $final
Write-Output $srtPath
