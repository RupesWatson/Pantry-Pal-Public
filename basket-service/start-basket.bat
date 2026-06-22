@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   Pantry Pal - Sainsbury's basket service
echo ============================================
echo.

REM 1) Bring the public tunnel up (background; persists with Tailscale).
echo [1/2] Starting Tailscale Funnel on port 8080...
tailscale funnel --bg 8080
if errorlevel 1 (
  echo.
  echo   ! Could not start the Tailscale funnel.
  echo     - Is Tailscale installed and signed in?
  echo     - If 'tailscale' is not recognised, edit this file and use the full path:
  echo       "C:\Program Files\Tailscale\tailscale.exe" funnel --bg 8080
  echo.
)

REM 2) Start the basket service. This window stays open while it runs.
echo [2/2] Starting basket service on http://localhost:8080
echo.
echo   Leave this window open while your wife is shopping.
echo   Close it (or press Ctrl+C) to stop the service for the night.
echo.
call npm run start

echo.
echo Service stopped.
pause
