@echo off
setlocal
cd /d "%~dp0.."
title MuviDB Auto Outreach Worker

if not exist "scratch" mkdir "scratch"

echo ==================================================== >> "scratch\outreach_startup.log"
echo [%date% %time%] Startup trigger initiated... >> "scratch\outreach_startup.log"

REM Wait 25 seconds for Wi-Fi / network connection to initialize after boot
timeout /t 25 /nobreak > nul

echo [%date% %time%] Running Instagram Outreach Worker (limit 25)... >> "scratch\outreach_startup.log"
call npx tsx scripts/instagram_outreach_worker.ts --limit 25 >> "scratch\outreach_startup.log" 2>&1

echo [%date% %time%] Outreach batch finished (exit %ERRORLEVEL%). >> "scratch\outreach_startup.log"
endlocal
