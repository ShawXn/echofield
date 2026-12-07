Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $root 'build'
$target = Join-Path $buildDir 'icon.ico'
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null

function New-IconPng([int]$size) {
  $bitmap = New-Object System.Drawing.Bitmap $size, $size
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $scale = $size / 256.0
  $background = [System.Drawing.Color]::FromArgb(255, 7, 10, 14)
  $bgBrush = New-Object System.Drawing.SolidBrush $background
  $rect = New-Object System.Drawing.RectangleF (10 * $scale), (10 * $scale), (236 * $scale), (236 * $scale)
  $radius = 52 * $scale
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $diameter = $radius * 2
  $path.AddArc($rect.X, $rect.Y, $diameter, $diameter, 180, 90)
  $path.AddArc($rect.Right - $diameter, $rect.Y, $diameter, $diameter, 270, 90)
  $path.AddArc($rect.Right - $diameter, $rect.Bottom - $diameter, $diameter, $diameter, 0, 90)
  $path.AddArc($rect.X, $rect.Bottom - $diameter, $diameter, $diameter, 90, 90)
  $path.CloseFigure()
  $graphics.FillPath($bgBrush, $path)

  $arcs = @(
    @{ radius = 82; width = 12; color = [System.Drawing.Color]::FromArgb(245, 244, 241, 232); start = 205; sweep = 248 },
    @{ radius = 55; width = 9; color = [System.Drawing.Color]::FromArgb(220, 184, 196, 173); start = 190; sweep = 258 },
    @{ radius = 30; width = 7; color = [System.Drawing.Color]::FromArgb(255, 217, 171, 85); start = 170; sweep = 270 }
  )
  foreach ($arc in $arcs) {
    $pen = New-Object System.Drawing.Pen $arc.color, ([Math]::Max(1.0, $arc.width * $scale))
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $diameter = 2 * $arc.radius * $scale
    $x = ($size - $diameter) / 2
    $graphics.DrawArc($pen, $x, $x, $diameter, $diameter, $arc.start, $arc.sweep)
    $pen.Dispose()
  }

  $dotBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 217, 171, 85))
  $dot = 18 * $scale
  $graphics.FillEllipse($dotBrush, ($size - $dot) / 2, ($size - $dot) / 2, $dot, $dot)

  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $stream.ToArray()
  $stream.Dispose()
  $dotBrush.Dispose()
  $bgBrush.Dispose()
  $path.Dispose()
  $graphics.Dispose()
  $bitmap.Dispose()
  return $bytes
}

$sizes = @(16, 24, 32, 48, 64, 128, 256)
$images = @()
foreach ($size in $sizes) {
  $images += ,@($size, (New-IconPng $size))
}
[System.IO.File]::WriteAllBytes((Join-Path $buildDir 'icon.png'), [byte[]]$images[-1][1])

$stream = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter $stream
$writer.Write([UInt16]0)
$writer.Write([UInt16]1)
$writer.Write([UInt16]$images.Count)
$offset = 6 + (16 * $images.Count)
foreach ($image in $images) {
  $size = $image[0]
  $bytes = $image[1]
  $writer.Write([byte]$(if ($size -ge 256) { 0 } else { $size }))
  $writer.Write([byte]$(if ($size -ge 256) { 0 } else { $size }))
  $writer.Write([byte]0)
  $writer.Write([byte]0)
  $writer.Write([UInt16]1)
  $writer.Write([UInt16]32)
  $writer.Write([UInt32]$bytes.Length)
  $writer.Write([UInt32]$offset)
  $offset += $bytes.Length
}
foreach ($image in $images) {
  $writer.Write([byte[]]$image[1])
}
$writer.Flush()
[System.IO.File]::WriteAllBytes($target, $stream.ToArray())
$writer.Dispose()
$stream.Dispose()

Write-Output $target
