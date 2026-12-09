param([Parameter(Mandatory)][string] $OutputPath)

Add-Type -AssemblyName System.Drawing

$bitmap = [Drawing.Bitmap]::new(288, 288)
$graphics = [Drawing.Graphics]::FromImage($bitmap)
$tile = [Drawing.Drawing2D.GraphicsPath]::new()
$bridge = [Drawing.Drawing2D.GraphicsPath]::new()
$river = [Drawing.Drawing2D.GraphicsPath]::new()
$brick = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#AE3B27'))
$cream = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#F3EEE7'))

try {
    $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.ScaleTransform(2, 2)
    $tile.AddArc(1, 2, 36, 36, 180, 90)
    $tile.AddArc(107, 2, 36, 36, 270, 90)
    $tile.AddArc(107, 106, 36, 36, 0, 90)
    $tile.AddArc(1, 106, 36, 36, 90, 90)
    $tile.CloseFigure()

    $bridge.AddLine(8, 91, 8, 68)
    $bridge.AddLine(8, 68, 28, 61)
    $bridge.AddLine(28, 61, 28, 54)
    $bridge.AddBezier(28, 54, 39, 52, 46, 48, 53, 44)
    $bridge.AddBezier(53, 44, 64, 37, 81, 36, 92, 43)
    $bridge.AddBezier(92, 43, 99, 48, 107, 52, 116, 54)
    $bridge.AddLine(116, 54, 116, 61)
    $bridge.AddLine(116, 61, 135, 68)
    $bridge.AddLine(135, 68, 135, 90)
    $bridge.AddLine(135, 90, 101, 90)
    $bridge.AddBezier(101, 90, 97, 72, 85, 63, 74, 63)
    $bridge.AddBezier(74, 63, 59, 63, 46, 73, 42, 89)
    $bridge.AddBezier(42, 89, 29, 88, 18, 89, 8, 91)
    $bridge.CloseFigure()

    $river.AddBezier(8, 111, 30, 93, 50, 91, 76, 101)
    $river.AddBezier(76, 101, 96, 110, 114, 114, 135, 105)
    $river.AddBezier(135, 105, 117, 122, 93, 124, 70, 115)
    $river.AddBezier(70, 115, 47, 105, 30, 103, 8, 111)
    $river.CloseFigure()

    $graphics.FillPath($brick, $tile)
    $graphics.FillPath($cream, $bridge)
    $graphics.FillPath($cream, $river)
    $bitmap.Save($OutputPath, [Drawing.Imaging.ImageFormat]::Png)
} finally {
    $graphics.Dispose()
    $bitmap.Dispose()
    $tile.Dispose()
    $bridge.Dispose()
    $river.Dispose()
    $brick.Dispose()
    $cream.Dispose()
}
