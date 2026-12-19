@echo off
cd /d "%~dp0"
docker compose up -d --build
if errorlevel 1 (
 echo Start Docker Desktop and check the output above.
 pause
 exit /b 1
)
timeout /t 4 >nul
start "" http://localhost:3000
