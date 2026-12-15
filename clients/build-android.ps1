# Run with PowerShell 7. Keep the signing store and its DPAPI-protected
# password together, under the current Windows user, outside public assets.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Join-Path $PSScriptRoot '..')
if(!$env:JAVA_HOME){$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'}
$env:Path="$env:JAVA_HOME\bin;$env:Path"
$bt="$env:ANDROID_HOME\build-tools\36.0.0"
$jar="$env:ANDROID_HOME\platforms\android-36\android.jar"
$work=Join-Path $env:TEMP ('chainvote-'+[guid]::NewGuid().ToString('N'))
$classes=Join-Path $work 'classes'
$src='clients/android'
$keyDir=Join-Path (Get-Location).Path 'data/android-release'
$apk='releases/clients/ChainVote-1.0.0-android.apk'
New-Item -ItemType Directory -Force $classes,$keyDir,'releases/clients' | Out-Null
& "$bt\aapt2.exe" compile --dir "$src/res" -o "$work/res.zip"
& "$bt\aapt2.exe" link -o "$work/unsigned.apk" -I $jar --manifest "$src/AndroidManifest.xml" "$work/res.zip"
& javac.exe -encoding UTF-8 --release 8 -classpath $jar -Xlint:-options -d $classes "$src/MainActivity.java"
& jar.exe cf "$work/app.jar" -C $classes .
& "$bt\d8.bat" --release --min-api 28 --lib $jar --output $work "$work/app.jar"
& jar.exe uf "$work/unsigned.apk" -C $work classes.dex
& "$bt\zipalign.exe" -f 4 "$work/unsigned.apk" "$work/aligned.apk"
$keystore="$keyDir/chainvote.p12"
$protected="$keyDir/secret.dpapi"
$scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser
if(!(Test-Path -LiteralPath $protected)){
  if(Test-Path -LiteralPath $keystore){throw 'Existing signing key requires original credentials.'}
  $key=[System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
  [IO.File]::WriteAllBytes($protected,[System.Security.Cryptography.ProtectedData]::Protect($key,$null,$scope))
}
$raw=[System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($protected),$null,$scope)
$env:CHAINVOTE_SIGN=[Convert]::ToHexString($raw)
try{
  if(!(Test-Path -LiteralPath $keystore)){
    & keytool.exe -genkeypair -storetype PKCS12 -keystore $keystore -alias chainvote -storepass:env CHAINVOTE_SIGN -keypass:env CHAINVOTE_SIGN -keyalg RSA -keysize 3072 -validity 10950 -dname 'CN=ChainVote Campus'
  }
  & "$bt\apksigner.bat" sign --ks $keystore --ks-key-alias chainvote --ks-pass env:CHAINVOTE_SIGN --out $apk "$work/aligned.apk"
}finally{Remove-Item Env:CHAINVOTE_SIGN}
& "$bt\apksigner.bat" verify --verbose --print-certs $apk
& "$bt\aapt.exe" dump badging $apk | Select-Object -First 7
