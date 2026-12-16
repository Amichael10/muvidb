@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0.."
title MuviDB Auto Outreach Worker

if not exist "scratch" mkdir "scratch"

set "LOG_FILE=scratch\outreach_startup.log"
set "STAMP_FILE=scratch\outreach_last_run.txt"

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "TODAY=%%i"

echo ==================================================== >> "%LOG_FILE%"
echo [%date% %time%] Startup trigger initiated [%TODAY%]... >> "%LOG_FILE%"

if not exist "%STAMP_FILE%" goto :wait_network
set "LAST_RUN="
set /p LAST_RUN=<"%STAMP_FILE%"
if not "%LAST_RUN%"=="%TODAY%" goto :wait_network
echo [%date% %time%] Already ran today [%TODAY%]; skipping duplicate run. >> "%LOG_FILE%"
goto :done

:wait_network
REM Wait up to 60 seconds for network/Wi-Fi readiness after Windows boot
echo [%date% %time%] Waiting for network connection... >> "%LOG_FILE%"
powershell -NoProfile -Command "$ok=$false; for($i=0;$i -lt 12;$i++){ try { $null=[System.Net.Dns]::GetHostEntry('muvidb.com'); $ok=$true; break } catch { Start-Sleep -Seconds 5 } }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
  echo [%date% %time%] Network unreachable after 60s; aborting batch. >> "%LOG_FILE%"
  goto :done
)

echo [%date% %time%] Ensuring daily outreach batch is queued limit 25... >> "%LOG_FILE%"
call npx tsx scripts/outreach_queue_talents.ts --limit 25 >> "%LOG_FILE%" 2>&1

echo [%date% %time%] Running Instagram Outreach Worker limit 25... >> "%LOG_FILE%"
call npx tsx scripts/instagram_outreach_worker.ts --limit 25 >> "%LOG_FILE%" 2>&1
set "EXIT_CODE=%ERRORLEVEL%"

if "%EXIT_CODE%"=="0" (
  > "%STAMP_FILE%" echo %TODAY%
)
echo [%date% %time%] Outreach batch finished [exit %EXIT_CODE%]. >> "%LOG_FILE%"

:done
endlocal
