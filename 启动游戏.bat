@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] Node.js not found.
  echo      Please install Node.js from https://nodejs.org/ and run this file again.
  echo.
  pause
  exit /b 1
)
node server.mjs --port 8788
if errorlevel 1 pause
endlocal