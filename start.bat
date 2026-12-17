@echo off
setlocal
title Weltrade Trading Terminal ^& Tick Replay Engine
cd /d "%~dp0"

set "PY_CMD="
py -3.14 -c "import MetaTrader5" >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3.14"
    goto :run_launcher
)
py -3.13 -c "import MetaTrader5" >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3.13"
    goto :run_launcher
)
py -3.12 -c "import MetaTrader5" >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3.12"
    goto :run_launcher
)
py -3.14 --version >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3.14"
    goto :run_launcher
)
set "PY_CMD=python"

:run_launcher
echo Using Python interpreter: %PY_CMD%
%PY_CMD% "%~dp0launcher.py" %*
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Failed to launch Weltrade Trading Terminal.
    echo Try running install.bat first to install missing dependencies.
    pause
    exit /b 1
)
exit /b 0
