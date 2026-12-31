@echo off
title DhundhSafe - Cloudflare Deploy
cd /d "%~dp0"
echo ============================================
echo   DhundhSafe - free Cloudflare deploy
echo   No GitHub push. No credit card.
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js not found on this laptop.
  echo     Install it free from https://nodejs.org  ^(LTS version^)
  echo     then double-click this file again.
  echo.
  pause
  exit /b 1
)
where npx >nul 2>nul
if errorlevel 1 (
  echo [X] npx not found. Reinstall Node.js LTS from https://nodejs.org
  echo.
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node --version') do echo Node %%v found.
echo.

echo Checking Cloudflare login...
call npx --yes wrangler whoami >nul 2>nul
if errorlevel 1 (
  echo Not logged in yet. A browser window will open:
  echo   1. Create a free Cloudflare account ^(email + password, no card^)
  echo      or log in if you already have one.
  echo   2. Click Allow / Authorize when asked.
  echo   3. Come back to this window - deploy continues automatically.
  echo.
  call npx --yes wrangler login
  if errorlevel 1 (
    echo.
    echo [X] Login did not complete. Run this file again and finish
    echo     the browser login step.
    echo.
    pause
    exit /b 1
  )
) else (
  echo Already logged in to Cloudflare.
)
echo.

echo Deploying DhundhSafe to Cloudflare...
echo ^(first time downloads wrangler - can take a minute^)
echo.
call npx --yes wrangler deploy
if errorlevel 1 (
  echo.
  echo [X] Deploy failed. Read the error above, fix it, run again.
  echo     Common: no internet, or login expired ^(run again to re-login^).
  echo.
  pause
  exit /b 1
)

echo.
echo ============================================
echo   DONE. Your live link is printed above, like:
echo   https://dhundhsafe.YOUR-NAME.workers.dev
echo.
echo   Open it on phone + laptop, create a room,
echo   share the ?room=CODE link - second device
echo   joins as Warden. Solo mode works too.
echo ============================================
echo.
pause
