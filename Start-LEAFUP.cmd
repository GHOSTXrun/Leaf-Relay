@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22.13 or later, then reopen this file. & pause & exit /b 1)
set "PORT=3000"
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 32;$i++){try{if((Invoke-WebRequest -UseBasicParsing -Uri http://localhost:3000/api/state -TimeoutSec 1).StatusCode -eq 200){Start-Process http://localhost:3000;break}}catch{};Start-Sleep -Milliseconds 250}"
node scripts/dev.mjs
if errorlevel 1 pause
