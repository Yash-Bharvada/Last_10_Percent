@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "try { if ((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:5173/' -TimeoutSec 2).Content.Contains('THE LAST 10%%')) { exit 0 } } catch {} ; exit 1"
if not errorlevel 1 (
 start "" "http://127.0.0.1:5173/"
 exit /b
)
if not exist node_modules\vite (
 call npm ci
 if errorlevel 1 goto failed
)
call npm run build
if errorlevel 1 goto failed
call npm run preview -- --host 127.0.0.1 --port 5173 --strictPort --open
if not errorlevel 1 exit /b
:failed
echo Launch stopped. See the message above.
pause
