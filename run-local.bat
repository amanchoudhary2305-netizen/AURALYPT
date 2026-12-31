@echo off
setlocal
cd /d "%~dp0"
echo ========================================
echo        AURALYPT v0.2.9
  echo   Dedicated Playlist Import workspace
 echo ========================================
echo.
netstat -ano | findstr ":4173" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo Port 4173 is already in use.
  echo Close the older AURALYPT black Command Prompt window with Ctrl+C,
  echo then double-click this run-local.bat again.
  pause
  exit /b 1
)
where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Install Python 3 first.
  pause
  exit /b 1
)
start "AURALYPT v0.2.9 Local Server" cmd /k "cd /d ""%~dp0"" && title AURALYPT v0.2.9 - Local Server && python -m http.server 4173"
timeout /t 2 /nobreak >nul
start "" http://localhost:4173/?auralypt=029
