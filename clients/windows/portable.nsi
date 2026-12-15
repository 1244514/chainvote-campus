Unicode true
Name "ChainVote"
RequestExecutionLevel user
OutFile "..\..\releases\clients\ChainVote-1.0.0-win-x64.exe"
Icon "..\..\test-results\app-build\chainvote.ico"
VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "ChainVote"
VIAddVersionKey "FileDescription" "ChainVote 校园投票"
VIAddVersionKey "FileVersion" "1.0.0"
VIAddVersionKey "LegalCopyright" "ChainVote 2026"
SilentInstall silent
SetCompressor /SOLID lzma
Section
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "..\..\test-results\app-build\ChainVote.exe"
  File "..\..\test-results\app-build\webview\lib\net462\Microsoft.Web.WebView2.Core.dll"
  File "..\..\test-results\app-build\webview\lib\net462\Microsoft.Web.WebView2.WinForms.dll"
  File "..\..\test-results\app-build\webview\runtimes\win-x64\native\WebView2Loader.dll"
  File "..\..\test-results\app-build\webview\LICENSE.txt"
  File "..\..\test-results\app-build\webview\NOTICE.txt"
  ExecWait '"$PLUGINSDIR\ChainVote.exe"'
  IfErrors 0 +2
    MessageBox MB_ICONSTOP "无法启动 ChainVote。请检查 .NET Framework 4.8 和 WebView2 运行环境。"
SectionEnd
