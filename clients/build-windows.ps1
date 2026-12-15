$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
Set-Location (Join-Path $PSScriptRoot '..')
$version='1.0.4370.26'
$work='test-results/app-build'
New-Item -ItemType Directory -Force $work,'releases/clients' | Out-Null
function Get-BuildPackage($url,$pkg,$digest,$target){
  if(!(Test-Path -LiteralPath $pkg)){Invoke-WebRequest -Uri $url -OutFile $pkg}
  if((Get-FileHash -LiteralPath $pkg).Hash -ne $digest){throw "Unexpected hash for $pkg"}
  Expand-Archive -LiteralPath $pkg -DestinationPath $target -Force
}
$wv="$work/webview"
Get-BuildPackage "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" "$work/webview.zip" '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4' $wv
Get-BuildPackage 'https://downloads.sourceforge.net/project/nsis/NSIS%203/3.11/nsis-3.11.zip' "$work/nsis.zip" 'C7D27F780DDB6CFFB4730138CD1591E841F4B7EDB155856901CDF5F214394FA1' $work
Add-Type -AssemblyName System.Drawing
$image=[Drawing.Bitmap]::new(108,108)
$g=[Drawing.Graphics]::FromImage($image)
$g.SmoothingMode='AntiAlias'
$g.Clear([Drawing.Color]::Transparent)
$brush=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#185041'))
$pen=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#DDF29F'),5)
$pen.LineJoin='Round'
$pen.StartCap='Round'
$pen.EndCap='Round'
$g.FillRectangle($brush,0,21,108,66)
$g.FillRectangle($brush,21,0,66,108)
foreach($x in 0,66){foreach($y in 0,66){$g.FillEllipse($brush,$x,$y,42,42)}}
function Draw-BallotStroke([int[]]$Coords){
  $points=for($i=0;$i -lt $Coords.Length;$i+=2){[Drawing.Point]::new($Coords[$i],$Coords[$i+1])}
  $g.DrawLines($pen,[Drawing.Point[]]$points)
}
Draw-BallotStroke @(30,56,26,56,26,82,82,82,82,56,76,56)
Draw-BallotStroke @(39,65,69,65)
Draw-BallotStroke @(31,43,53,21,77,45,55,67)
Draw-BallotStroke @(46,43,52,49,64,37)
$ico=[Drawing.Icon]::FromHandle($image.GetHicon())
$stream=[IO.File]::Create((Join-Path (Get-Location).Path "$work/chainvote.ico"))
try{$ico.Save($stream)}finally{$stream.Dispose();$ico.Dispose();$g.Dispose();$image.Dispose()}
$core="$wv/lib/net462/Microsoft.Web.WebView2.Core.dll"
$forms="$wv/lib/net462/Microsoft.Web.WebView2.WinForms.dll"
$csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /win32manifest:clients\windows\app.manifest "/win32icon:$work/chainvote.ico" "/r:$core" "/r:$forms" "/out:$work/ChainVote.exe" clients\windows\Program.cs
& "$work/nsis-3.11/makensis.exe" /V2 /INPUTCHARSET UTF8 clients\windows\portable.nsi
