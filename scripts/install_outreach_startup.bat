@echo off
setlocal
cd /d "%~dp0.."

set "TARGET=%~dp0run_outreach_on_startup.bat"
set "STARTUP_LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\MuviDB_AutoOutreach.lnk"

echo Creating Windows Startup shortcut at:
echo %STARTUP_LNK%

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('%STARTUP_LNK%'); $s.TargetPath = '%TARGET%'; $s.WorkingDirectory = '%CD%'; $s.WindowStyle = 7; $s.Description = 'MuviDB Automated Instagram Outreach Worker'; $s.Save()"

if %ERRORLEVEL% EQU 0 (
  echo.
  echo Installed! MuviDB Outreach will automatically check the queue and send DMs whenever this laptop starts up and signs in.
  echo Logs will be saved to scratch\outreach_startup.log
) else (
  echo.
  echo Failed to create Startup shortcut.
)
pause
