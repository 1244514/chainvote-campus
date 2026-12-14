@echo off
setlocal
cd /d "%~dp0"
title ChainVote DApp
if not exist "node_modules\ganache" (
  call npm ci
  if errorlevel 1 goto failed
)
call npm run demo -- --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start ChainVote. Check Node.js 24+, dependencies and port 5188.
pause
exit /b 1
