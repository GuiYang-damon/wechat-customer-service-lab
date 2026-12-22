# Reproducible local SDK build with a disposable test key. No downloads or installation.
$ErrorActionPreference='Stop'
$here=$PSScriptRoot
$tools=(Get-Item -LiteralPath "$env:ANDROID_HOME\build-tools\36.0.0").FullName
$platform=(Get-Item -LiteralPath "$env:ANDROID_HOME\platforms\android-36\android.jar").FullName
$javac=(Get-Item -LiteralPath "$env:JAVA_HOME\bin\javac.exe").FullName
$java=(Get-Item -LiteralPath "$env:JAVA_HOME\bin\java.exe").FullName
$jarExe=(Get-Item -LiteralPath "$env:JAVA_HOME\bin\jar.exe").FullName
$keyExe=(Get-Item -LiteralPath "$env:JAVA_HOME\bin\keytool.exe").FullName
$aapt=(Get-Item -LiteralPath "$tools\aapt2.exe").FullName
$align=(Get-Item -LiteralPath "$tools\zipalign.exe").FullName
$dex=(Get-Item -LiteralPath "$tools\lib\d8.jar").FullName
$sign=(Get-Item -LiteralPath "$tools\lib\apksigner.jar").FullName
$lambdas=(Get-Item -LiteralPath "$tools\core-lambda-stubs.jar").FullName
$base=Join-Path $here 'build'
$work=Join-Path $base ("job-"+[System.Guid]::NewGuid().ToString('N').Substring(0,8))
$dist=Join-Path $here 'deliver'
foreach($dir in @($base,$work,"$work\classes","$work\test",$dist)){
 if(!(Test-Path -LiteralPath $dir)){[void][IO.Directory]::CreateDirectory($dir)}
}
$src=@(Get-ChildItem -LiteralPath "$here\android\src" -Filter '*.java' -File | ForEach-Object {$_.FullName})
& $javac -encoding UTF-8 --release 8 -d "$work\test" "$here\android\src\Guard.java" "$here\tests\GuardCheck.java"
if($LASTEXITCODE -ne 0){throw 'JVM test compile'}
& $java -cp "$work\test" cn.daimon.wxtest.GuardCheck
if($LASTEXITCODE -ne 0){throw 'JVM test failed'}
& $javac '-J-Duser.language=en' -encoding UTF-8 -source 8 -target 8 -bootclasspath "$lambdas;$platform" -d "$work\classes" @src
if($LASTEXITCODE -ne 0){throw 'Android compilation'}
& $jarExe cf "$work\input.jar" -C "$work\classes" .
if($LASTEXITCODE -ne 0){throw 'Jar failed'}
& $java -cp $dex com.android.tools.r8.D8 --min-api 28 --lib $platform --output $work "$work\input.jar"
if($LASTEXITCODE -ne 0){throw 'D8 failed'}
& $aapt link --manifest "$here\android\AndroidManifest.xml" -I $platform -o "$work\resources.apk"
if($LASTEXITCODE -ne 0){throw 'AAPT2 failed'}
$pack=[IO.Compression.ZipFile]::Open("$work\resources.apk",[IO.Compression.ZipArchiveMode]::Update)
try {
 [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($pack,"$work\classes.dex",'classes.dex',[IO.Compression.CompressionLevel]::NoCompression)
} finally { $pack.Dispose() }
& $align -p 4 "$work\resources.apk" "$work\aligned.apk"
if($LASTEXITCODE -ne 0){throw 'zipalign failed'}
$keyPath=Join-Path $base 'local-test-only.p12'
if(!(Test-Path -LiteralPath $keyPath)){
 & $keyExe -genkeypair -storetype PKCS12 -keystore $keyPath -storepass android -keypass android -alias wxlab -dname 'CN=Local Test Only' -keyalg RSA -keysize 2048 -validity 3650 -noprompt
 if($LASTEXITCODE -ne 0){throw 'Test key failed'}
}
$apk=Join-Path $dist 'WeChat-Test-0.1.apk'
& $java -jar $sign sign --ks $keyPath --ks-pass pass:android --ks-key-alias wxlab --v4-signing-enabled false --out $apk "$work\aligned.apk"
if($LASTEXITCODE -ne 0){throw 'Signing failed'}
& $java -jar $sign verify --verbose $apk
if($LASTEXITCODE -ne 0){throw 'Signature verification failed'}
& $align -c 4 $apk
if($LASTEXITCODE -ne 0){throw 'Zip alignment failed'}
$info=& $aapt dump badging $apk
if($LASTEXITCODE -ne 0){throw 'APK info failed'}
$info | Where-Object {$_ -match '^(package:|uses-permission:|launchable-activity|sdkVersion|targetSdkVersion)'}
if(($info -join ' ') -match 'android.permission.INTERNET|BIND_ACCESSIBILITY_SERVICE'){throw 'unexpected privilege'}
Get-FileHash -Algorithm SHA256 -LiteralPath $apk | Format-List Path,Hash
