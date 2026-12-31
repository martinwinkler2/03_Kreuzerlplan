@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js fehlt. Bitte von https://nodejs.org installieren.
  pause
  exit /b 1
)
if not exist .env (
  copy .env.example .env >nul
  echo Bitte in der Datei .env hinter PGPASSWORD= das Datenbankpasswort eintragen,
  echo speichern und dieses Fenster danach mit einer Taste fortsetzen.
  start "" notepad .env
  pause
)
if not exist node_modules\pg (
  echo Einmalige Einrichtung ...
  call npm ci --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node server\start.js --browser
pause
