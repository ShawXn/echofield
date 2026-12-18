Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Speech
Add-Type -AssemblyName System.Windows.Forms

$root = Split-Path -Parent $PSScriptRoot
$output = Join-Path $root 'deliverables'
$work = Join-Path $output 'video-preview'
New-Item -ItemType Directory -Path $work -Force | Out-Null

$ffmpeg = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -File -Filter ffmpeg.exe -ErrorAction Stop |
  Select-Object -First 1 -ExpandProperty FullName
$ffprobe = Join-Path (Split-Path -Parent $ffmpeg) 'ffprobe.exe'
$boldFont = New-Object System.Drawing.Font 'Microsoft YaHei', 34, ([System.Drawing.FontStyle]::Bold)
$smallFont = New-Object System.Drawing.Font 'Microsoft YaHei', 19
$captionFont = New-Object System.Drawing.Font 'Microsoft YaHei', 28
$titleFont = New-Object System.Drawing.Font 'Microsoft YaHei', 74, ([System.Drawing.FontStyle]::Bold)
$subtitleFont = New-Object System.Drawing.Font 'Microsoft YaHei', 30

$scenes = @(
  @{
    Title = 'Echofield 声场'
    Caption = 'AI 音乐日记与场景歌单策展桌面应用'
    Narration = '这是一份自动旁白预览，正式提交需要使用本人声音重录。Echofield 声场把一句场景描述，转化为可保存、可播放、可编辑、可反馈的本地 AI 歌单。'
    Image = Join-Path $root 'build\icon.png'
    TitleOnly = $true
  },
  @{
    Title = '01 安装'
    Caption = 'Windows 安装向导，选择当前用户即可完成安装'
    Narration = '演示从安装开始。双击零点二点四安装程序，选择仅为当前用户安装，然后按下一步完成安装。安装包内包含桌面主进程、SQLite、本地 AI 和网易云本地接口。'
    Image = Join-Path $root 'refs\installer-window-024.png'
  },
  @{
    Title = '02 主界面'
    Caption = '我的歌单、发现、搜索、AI 策展与本地播放器'
    Narration = '启动后进入主窗口。顶部可以切换我的歌单、发现、搜索和 AI 策展，底部播放器保持固定。首次使用时界面引导扫码登录，并为空列表和加载失败提供明确状态。'
    Image = Join-Path $root 'refs\login-fix-package-check.png'
  },
  @{
    Title = '03 场景输入'
    Caption = '用一句自然语言描述当前情境'
    Narration = '进入 AI 策展，用户可以直接描述活动、情绪、节奏和数量。默认使用本地模型，不需要密钥；只有主动配置 DeepSeek 后，场景和候选上下文才会发送给第三方模型。'
    Image = Join-Path $root 'refs\curator-main-024.png'
  },
  @{
    Title = '04 AI 生成'
    Caption = '候选缓存、本地分类、排序和严格 JSON 校验'
    Narration = '应用先获取并缓存真实候选，再输出歌曲编号、顺序、理由和置信度。程序逐首校验候选编号、重复项、顺序和理由，只有全部合法才写入 SQLite。'
    Image = Join-Path $root 'refs\curator-result-024.png'
  },
  @{
    Title = '05 播放、反馈与编辑'
    Caption = '本地歌单支持改名、修改理由、调整曲序和移除单曲'
    Narration = '结果可以播放、反馈、导出或删除。编辑窗口支持改名、修改理由、上移下移和移除单曲，保存时通过事务写回 SQLite，并清除不再适用的旧反馈。'
    Image = Join-Path $root 'refs\curator-editor-check.png'
  },
  @{
    Title = '06 异常回退'
    Caption = '接口失败时使用本地缓存，模型失败时切回本地模型'
    Narration = '断开网络后，应用从本地歌曲表读取缓存继续策展，并标注本地缓存。如果 DeepSeek 失败，也会切换到本地模型并说明原因，不会卡死或丢失输入。'
    Image = Join-Path $root 'refs\curator-offline-cache-check.png'
  },
  @{
    Title = '07 工程与数据'
    Caption = 'SQLite 6 张业务表，自动化测试覆盖核心契约'
    Narration = '本地数据库包含歌曲、歌单、曲目、收听记录、AI 结果和设置六张业务表。测试覆盖两种 AI 契约、密钥校验、歌单增删改查、重启持久化和扫码恢复。'
    Image = Join-Path $root 'deliverables\assets\architecture.png'
  },
  @{
    Title = '08 交付说明'
    Caption = '安装包与源码已生成，正式提交前需本人重录旁白'
    Narration = '当前安装包版本为零点二点四，源码仓库为 github dot com slash ShawXn slash echofield，Git 历史保留基线和十二轮升级提交。这份自动配音成片仅用于对稿和镜头参考。'
    Image = $null
    TitleOnly = $false
  }
)

function Get-WrappedLines([System.Drawing.Graphics]$graphics, [string]$text, [System.Drawing.Font]$font, [float]$maxWidth) {
  $words = $text.ToCharArray()
  $lines = New-Object System.Collections.Generic.List[string]
  $current = ''
  foreach ($char in $words) {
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
  $whiteBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 246, 245, 240))
  $grayBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 170, 176, 184))
  $mutedBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 116, 124, 134))

  $graphics.DrawString('ECHOFIELD 0.2.4  /  AUTO NARRATION PREVIEW', $smallFont, $mutedBrush, 64, 42)
  $graphics.DrawString(('{0:D2} / {1:D2}' -f ($index + 1), $scenes.Count), $smallFont, $mutedBrush, 1710, 42)
  $graphics.FillEllipse($accentBrush, 54, 94, 10, 10)

  if ($scene.TitleOnly) {
    $icon = [System.Drawing.Image]::FromFile($scene.Image)
    Draw-CenteredImage $graphics $icon ([System.Drawing.RectangleF]::new(840, 120, 240, 240))
    $icon.Dispose()
    $titleSize = $graphics.MeasureString($scene.Title, $titleFont)
    $graphics.DrawString($scene.Title, $titleFont, $whiteBrush, (1920 - $titleSize.Width) / 2, 405)
    $subtitleSize = $graphics.MeasureString($scene.Caption, $subtitleFont)
    $graphics.DrawString($scene.Caption, $subtitleFont, $grayBrush, (1920 - $subtitleSize.Width) / 2, 515)
    $note = '自动旁白预览 · 正式提交需本人重录旁白'
    $noteSize = $graphics.MeasureString($note, $smallFont)
    $graphics.DrawString($note, $smallFont, $accentBrush, (1920 - $noteSize.Width) / 2, 610)
  } else {
    if ($scene.Image) {
      $image = [System.Drawing.Image]::FromFile($scene.Image)
      Draw-CenteredImage $graphics $image ([System.Drawing.RectangleF]::new(120, 86, 1680, 790))
      $image.Dispose()
    } else {
      $titleSize = $graphics.MeasureString($scene.Title, $titleFont)
      $graphics.DrawString($scene.Title, $titleFont, $whiteBrush, (1920 - $titleSize.Width) / 2, 250)
      $repo = 'github.com/ShawXn/echofield'
      $repoSize = $graphics.MeasureString($repo, $subtitleFont)
      $graphics.DrawString($repo, $subtitleFont, $accentBrush, (1920 - $repoSize.Width) / 2, 385)
      $details = @(
        '安装包：release / Echofield Setup 0.2.4.exe',
        '文档：Word / PDF 作品说明与完成度对照表',
        '数据库：SQLite，6 张业务表，支持歌单编辑',
        '验证：AI、DeepSeek、CRUD、会话测试均通过'
      )
      $y = 470
      foreach ($line in $details) {
        $graphics.DrawString($line, $captionFont, $grayBrush, 470, $y)
        $y += 64
      }
    }
    $graphics.DrawString($scene.Title, $boldFont, $whiteBrush, 64, 906)
    $captionLines = Get-WrappedLines $graphics $scene.Caption $captionFont 1760
    $y = 964
    foreach ($line in $captionLines) {
      $graphics.DrawString($line, $captionFont, $grayBrush, 64, $y)
      $y += 40
    }
  }

  $path = Join-Path $work ('slide-{0:D2}.png' -f ($index + 1))
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $graphics.Dispose()
  $bitmap.Dispose()
  $whiteBrush.Dispose()
  $grayBrush.Dispose()
  $mutedBrush.Dispose()
  $accentBrush.Dispose()
  return $path
}

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Kangkang')
$synth.Rate = 0
$synth.Volume = 100
$segmentFiles = @()

for ($index = 0; $index -lt $scenes.Count; $index++) {
  $scene = $scenes[$index]
  $slide = New-Slide $scene $index
  $wav = Join-Path $work ('narration-{0:D2}.wav' -f ($index + 1))
  $synth.SetOutputToWaveFile($wav)
  $synth.Speak($scene.Narration)
  $synth.SetOutputToNull()

  $durationText = & $ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 $wav
  $duration = [double]::Parse($durationText.Trim(), [System.Globalization.CultureInfo]::InvariantCulture)
  $videoDuration = [Math]::Max(4.0, $duration + 0.45)
  $segment = Join-Path $work ('segment-{0:D2}.mp4' -f ($index + 1))
  & $ffmpeg -y -hide_banner -loglevel error -loop 1 -framerate 30 -i $slide -i $wav `
    -c:v libx264 -preset veryfast -tune stillimage -pix_fmt yuv420p `
    -c:a aac -b:a 160k -af 'apad=pad_dur=0.45' -t $videoDuration $segment
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for scene $($index + 1)" }
  $segmentFiles += $segment
}

$list = Join-Path $work 'segments.txt'
$segmentFiles | ForEach-Object { "file '$($_ -replace '\\','/')'" } | Set-Content -Encoding UTF8 $list
$final = Join-Path $output 'Echofield_演示视频自动旁白_v0.2.4.mp4'
& $ffmpeg -y -hide_banner -loglevel error -f concat -safe 0 -i $list -c copy -movflags +faststart $final
if ($LASTEXITCODE -ne 0) { throw 'ffmpeg concat failed' }

$synth.Dispose()
$boldFont.Dispose()
$smallFont.Dispose()
$captionFont.Dispose()
$titleFont.Dispose()
$subtitleFont.Dispose()
Write-Output $final
