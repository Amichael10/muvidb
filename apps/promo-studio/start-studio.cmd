@echo off
cd /d "%~dp0..\.."
start "MuviDB Promo Studio" cmd /k "node apps\promo-studio\studio.mjs"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4100/"
