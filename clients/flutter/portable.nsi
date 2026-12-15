Unicode true
Name "ChainVote"
RequestExecutionLevel user
OutFile "ChainVote-2.0.0-win-x64.exe"
Icon "windows\runner\resources\app_icon.ico"
VIProductVersion "2.0.0.0"
VIAddVersionKey "ProductName" "ChainVote"
VIAddVersionKey "FileDescription" "ChainVote 校园投票"
VIAddVersionKey "FileVersion" "2.0.0"
VIAddVersionKey "LegalCopyright" "ChainVote 2026"
SilentInstall silent
SetCompressor /SOLID lzma
Section
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /r "build\windows\x64\runner\Release\*.*"
  File "$%CV_CRT%\msvcp140*.dll"
  File "$%CV_CRT%\vcruntime140*.dll"
  File "$%CV_CRT%\concrt140.dll"
  ExecWait '"$PLUGINSDIR\ChainVote.exe"'
  IfErrors 0 +2
    MessageBox MB_ICONSTOP "无法启动 ChainVote，请确认 Windows 版本支持 x64 应用。"
SectionEnd
