$ErrorActionPreference = 'Stop'
$runtime = (Get-Command -Name node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
if (-not (Test-Path -LiteralPath $runtime -PathType Leaf)) {throw 'Node.js 22 is required.'}
$entry=(Get-Item -LiteralPath (Join-Path $PSScriptRoot 'pc\local.cjs')).FullName
& $runtime $entry
if ($LASTEXITCODE -ne 0){throw "Local service exited with status $LASTEXITCODE"}
