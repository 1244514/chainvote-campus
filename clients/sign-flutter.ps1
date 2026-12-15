param([Parameter(Mandatory)][string]$UnsignedApk)
# Run with PowerShell 7. Keep the signing store and its DPAPI-protected
# password together, under the current Windows user, outside public assets.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Join-Path $PSScriptRoot '..')
if(!$env:JAVA_HOME){$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'}
$env:Path="$env:JAVA_HOME\bin;$env:Path"
$bt="$env:ANDROID_HOME\build-tools\36.0.0"
$keyDir=Join-Path (Get-Location).Path 'data/android-release'
$apk='releases/clients/ChainVote-2.0.0-android.apk'
$keystore="$keyDir/chainvote.p12"
$protected="$keyDir/secret.dpapi"
$scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser
if(!(Test-Path $keystore)){throw "Missing original key"}
$raw=[System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($protected),$null,$scope)
$env:CHAINVOTE_SIGN=[Convert]::ToHexString($raw)
try{
  & "$bt\apksigner.bat" sign --ks $keystore --ks-key-alias chainvote --ks-pass env:CHAINVOTE_SIGN --out $apk $UnsignedApk
}finally{Remove-Item Env:CHAINVOTE_SIGN}
& "$bt\apksigner.bat" verify --verbose --print-certs $apk
& "$bt\aapt.exe" dump badging $apk | Select-Object -First 7
