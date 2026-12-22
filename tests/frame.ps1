# Generate synthetic test frames in memory. No desktop or chat capture.
param([int]$Frame=0)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$bmp=[Drawing.Bitmap]::new(980,440)
$paint=[Drawing.Graphics]::FromImage($bmp)
$paint.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$paint.Clear([Drawing.Color]::White)
$fontsize=[Drawing.Font]::new('Microsoft YaHei',30,[Drawing.FontStyle]::Regular,[Drawing.GraphicsUnit]::Pixel)
$sample1=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('5a6d6amsMzIw5pu05o2i5Yi56L2m54mH'))
$sample2=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('5piO5aSp5LiL5Y2I5LiJ54K5'))
$dialog=@($sample1,'OK 218',$sample2,'OK 219',$sample2)
for ($i=0;$i -lt 3;$i++){
  $index=$Frame+$i
  $x=if($index%2){716}else{35}
  $paint.DrawString($dialog[$index],$fontsize,[Drawing.Brushes]::Black,$x,55+110*$i)
}
$ms=[IO.MemoryStream]::new()
$bmp.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
[Console]::WriteLine([Convert]::ToBase64String($ms.ToArray()))
$ms.Dispose();$paint.Dispose();$bmp.Dispose();$fontsize.Dispose()
