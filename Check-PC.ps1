$ErrorActionPreference='Stop'
$runtime=(Get-Command -Name node.exe -CommandType Application | Select-Object -First 1).Source
foreach($file in @('tests\pc.cjs','tests\page.cjs')){
    $test=(Get-Item -LiteralPath (Join-Path $PSScriptRoot $file)).FullName
    & $runtime $test
    if($LASTEXITCODE -ne 0){throw "Test failed: $file"}
}
