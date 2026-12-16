@echo off
cd /d "%~dp0.."
start "" pythonw.exe "%~dp0..\webapp\silent_supervisor.pyw" --open-browser
exit /b 0
