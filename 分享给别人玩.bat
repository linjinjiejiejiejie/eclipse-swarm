@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] 未找到 Node.js，请先安装： https://nodejs.org/
  echo.
  pause
  exit /b 1
)
cls
node tools\share.mjs --port 8788
echo.
echo  （分享已结束，按任意键关闭窗口）
pause >nul
endlocal