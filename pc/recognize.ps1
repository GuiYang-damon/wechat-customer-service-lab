# Local-only OCR worker. Frames are PNG bytes in memory. Nothing is persisted.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Globalization.Language,Windows.Foundation,ContentType=WindowsRuntime]
$script:taskFactory=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Length -eq 1 -and
    $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
} | Select-Object -First 1
function Wait-LocalOcrResult($Operation,[Type]$Kind) {
    $fn=$script:taskFactory.MakeGenericMethod($Kind)
    $job=$fn.Invoke($null,@($Operation))
    return $job.GetAwaiter().GetResult()
}
function Send-LocalOcrLine($Value) {
    $json=ConvertTo-Json -InputObject $Value -Depth 6 -Compress
    [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
}
$lang=[Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | Where-Object { $_.LanguageTag -like 'zh-Hans*' -or $_.LanguageTag -eq 'zh-CN' } | Select-Object -First 1
if (!$lang) { Send-LocalOcrLine @{error='NO_ZH_OCR'};exit 2 }
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if (!$engine -or !$script:taskFactory) { Send-LocalOcrLine @{error='OCR_INIT'};exit 3 }
Send-LocalOcrLine @{lang=$lang.LanguageTag}
while ($null -ne ($line=[Console]::ReadLine())) {
    $bitmap=$null; $stream=$null; $bytes=$null; $inputStream=$null
    try {
        $bytes=[Convert]::FromBase64String($line)
        $inputStream=[System.IO.MemoryStream]::new($bytes,$false)
        $stream=[System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($inputStream)
        $decoder=Wait-LocalOcrResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        if ([long]$decoder.PixelWidth * [long]$decoder.PixelHeight -gt 5000000) { throw 'DIMENSION' }
        $bitmap=Wait-LocalOcrResult ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore)) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $result=Wait-LocalOcrResult ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $items=@(foreach($row in $result.Lines){
            $words=@($row.Words)
            if(!$words.Length) {continue}
            $rc=$words[0].BoundingRect
            $right=$words[-1].BoundingRect
            [ordered]@{t=$row.Text;x=[int]$rc.X;y=[int]$rc.Y;r=[int]($right.X+$right.Width)}
        })
        Send-LocalOcrLine @{rows=$items;w=$bitmap.PixelWidth;h=$bitmap.PixelHeight}
    } catch {
        Send-LocalOcrLine @{error='OCR_FRAME'}
    } finally {
        if ($bitmap){$bitmap.Dispose()}
        if ($stream){$stream.Dispose()}
        if ($inputStream){$inputStream.Dispose()}
        $line=$null;$result=$null;$bytes=$null;$items=$null
    }
}
