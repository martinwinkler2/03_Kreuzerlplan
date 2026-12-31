@echo off
title Kreuzerlplan
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte Node.js installieren: https://nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules\pg\package.json" (
  echo Einmalige Einrichtung ...
  call npm ci --omit=dev
  if errorlevel 1 (
    echo Die Einrichtung ist fehlgeschlagen. Dafuer ist einmal Internet noetig.
    pause
    exit /b 1
  )
)
node server\start.js --browser
if errorlevel 1 pause
