# Generates public\oracle.ico from the exact Oracle Bat silhouette and creates Oracle.lnk pointing to start.bat.
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$icoPath = Join-Path $root 'public\oracle.ico'
$batPath = Join-Path $root 'start.bat'
$lnkPath = Join-Path $root 'Oracle.lnk'

$batPts = @(
  @(0,-14.5), @(6.8,-14.5), @(10,-33.5), @(14.2,-13), @(17.1,-12.3), @(20.1,-12.5),
  @(23.2,-13.6), @(26.5,-15.5), @(29.7,-18.3), @(32.8,-21.9), @(35.8,-26.3), @(38.5,-31.5),
  @(44.7,-30.1), @(51,-28.9), @(57.5,-28), @(64.2,-27.3), @(70.9,-26.8), @(77.8,-26.6),
  @(84.8,-26.7), @(92,-27.1), @(99.3,-27.7), @(106.8,-28.6), @(114.3,-29.9), @(122,-31.5),
  @(115.4,-27.1), @(109.3,-22.8), @(103.8,-18.4), @(98.8,-14.1), @(94.4,-9.8), @(90.5,-5.4),
  @(87.3,-1.1), @(84.6,3.3), @(82.5,7.7), @(81,12), @(76.5,8.2), @(72,5.6),
  @(67.7,4.1), @(63.4,3.6), @(59.2,4.2), @(55.2,5.8), @(51.4,8.4), @(47.8,12),
  @(44.5,16.5), @(40,13.2), @(35.6,11.2), @(31.3,10.3), @(27.1,10.6), @(23.1,11.9),
  @(19.2,14), @(15.6,16.9), @(12.1,20.4), @(9,24.5), @(6.7,27.8), @(4.8,30.9),
  @(3.2,33.6), @(1.9,36.1), @(0.8,38.4), @(0,40.5),
  @(-0.8,38.4), @(-1.9,36.1), @(-3.2,33.6), @(-4.8,30.9), @(-6.7,27.8), @(-9,24.5),
  @(-12.1,20.4), @(-15.6,16.9), @(-19.2,14), @(-23.1,11.9), @(-27.1,10.6), @(-31.3,10.3),
  @(-35.6,11.2), @(-40,13.2), @(-44.5,16.5), @(-47.8,12), @(-51.4,8.4), @(-55.2,5.8),
  @(-59.2,4.2), @(-63.4,3.6), @(-67.7,4.1), @(-72,5.6), @(-76.5,8.2), @(-81,12),
  @(-82.5,7.7), @(-84.6,3.3), @(-87.3,-1.1), @(-90.5,-5.4), @(-94.4,-9.8), @(-98.8,-14.1),
  @(-103.8,-18.4), @(-109.3,-22.8), @(-115.4,-27.1), @(-122,-31.5), @(-114.3,-29.9),
  @(-106.8,-28.6), @(-99.3,-27.7), @(-92,-27.1), @(-84.8,-26.7), @(-77.8,-26.6),
  @(-70.9,-26.8), @(-64.2,-27.3), @(-57.5,-28), @(-51,-28.9), @(-44.7,-30.1), @(-38.5,-31.5),
  @(-35.8,-26.3), @(-32.8,-21.9), @(-29.7,-18.3), @(-26.5,-15.5), @(-23.2,-13.6),
  @(-20.1,-12.5), @(-17.1,-12.3), @(-14.2,-13), @(-10,-33.5), @(-6.8,-14.5)
)

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Render-IconPng([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = $size / 512.0
  # Obsidian squircle background
  $bgPath = New-RoundedRectPath 0 0 $size $size (108 * $s)
  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 9, 10, 13))
  $g.FillPath($bgBrush, $bgPath)

  # Subtle radial gold glow behind emblem
  $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath.AddEllipse((70 * $s), (95 * $s), (372 * $s), (322 * $s))
  $glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
  $glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(72, 244, 196, 48)
  $glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 244, 196, 48))
  $g.FillPath($glowBrush, $glowPath)

  # Gold border frame
  $penW = [Math]::Max(1.0, 8.0 * $s)
  $pad = 24.0 * $s
  $ringPath = New-RoundedRectPath $pad $pad ($size - 2 * $pad) ($size - 2 * $pad) (88 * $s)
  $ringPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(140, 244, 196, 48), $penW)
  $g.DrawPath($ringPen, $ringPath)

  # Sculpted Bat emblem in crisp Gotham Gold
  $pts = New-Object 'System.Drawing.PointF[]' $batPts.Count
  for ($i = 0; $i -lt $batPts.Count; $i++) {
    $px = (256.0 + $batPts[$i][0] * 1.65) * $s
    $py = (262.0 + $batPts[$i][1] * 1.65) * $s
    $pts[$i] = New-Object System.Drawing.PointF($px, $py)
  }
  $goldBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, (200 * $s))),
    (New-Object System.Drawing.PointF(0, (340 * $s))),
    [System.Drawing.Color]::FromArgb(255, 255, 229, 127),
    [System.Drawing.Color]::FromArgb(255, 204, 148, 12)
  )
  $g.FillPolygon($goldBrush, $pts)

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()

  $ms.Dispose(); $goldBrush.Dispose(); $ringPen.Dispose(); $ringPath.Dispose()
  $glowBrush.Dispose(); $glowPath.Dispose(); $bgBrush.Dispose(); $bgPath.Dispose()
  $g.Dispose(); $bmp.Dispose()
  return ,$bytes
}

# Write multi-resolution ICO (PNG frames inside standard ICO container)
$sizes = @(16, 32, 48, 64, 256)
$frames = @()
foreach ($sz in $sizes) {
  $frames += ,@{ Size = $sz; Bytes = (Render-IconPng $sz) }
}

$fs = [System.IO.File]::Open($icoPath, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)            # reserved
$bw.Write([UInt16]1)            # type: icon
$bw.Write([UInt16]$frames.Count)

$offset = 6 + (16 * $frames.Count)
foreach ($f in $frames) {
  $dim = if ($f.Size -ge 256) { [byte]0 } else { [byte]$f.Size }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)            # palette
  $bw.Write([byte]0)            # reserved
  $bw.Write([UInt16]1)          # color planes
  $bw.Write([UInt16]32)         # bpp
  $bw.Write([UInt32]$f.Bytes.Length)
  $bw.Write([UInt32]$offset)
  $offset += $f.Bytes.Length
}
foreach ($f in $frames) {
  $bw.Write($f.Bytes)
}
$bw.Flush(); $bw.Close(); $fs.Close()

# Create Oracle.lnk pointing to start.bat with the custom icon
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($lnkPath)
$sc.TargetPath = $batPath
$sc.WorkingDirectory = $root
$sc.IconLocation = "$icoPath,0"
$sc.Description = 'Launch Oracle — 2027 Life Planner'
$sc.WindowStyle = 7 # Minimized console window so it launches cleanly like an app
$sc.Save()

Write-Host "Created: $icoPath ($((Get-Item $icoPath).Length) bytes)"
Write-Host "Created: $lnkPath"
