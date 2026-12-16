@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
    echo Branch Desk needs Node.js to run.
    pause
    exit /b 1
)
set "HOST=0.0.0.0"
node server.js
if errorlevel 1 pause
