@echo off
rem Ban local (Admin > Cai dat local): bam dup de chay. Tu cap nhat, cai thu vien va build khi can (scripts\local.mjs).
title Quay so - ban local
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js. Xem Admin ^> Cai dat local, buoc 2.
  pause
  exit /b 1
)
if not exist ".env.local" (
  echo Chua co tep .env.local. Xem Admin ^> Cai dat local, buoc 5.
  pause
  exit /b 1
)
node scripts\local.mjs --open
pause
