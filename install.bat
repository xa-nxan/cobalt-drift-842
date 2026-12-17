@echo off
setlocal
title Weltrade Trading Terminal - Dependency Installer
color 0B

echo ============================================================================
echo    WELTRADE SYNTHETICS TRADING TERMINAL - FULL DEPENDENCY INSTALLER
echo ============================================================================
echo.

cd /d "%~dp0"

set "PY_CMD="
py -3.14 --version >nul 2>&1
if %errorlevel% equ 0 set "PY_CMD=py -3.14"
if "%PY_CMD%"=="" (
    py -3.13 --version >nul 2>&1
    if %errorlevel% equ 0 set "PY_CMD=py -3.13"
)
if "%PY_CMD%"=="" (
    py -3.12 --version >nul 2>&1
    if %errorlevel% equ 0 set "PY_CMD=py -3.12"
)
if "%PY_CMD%"=="" set "PY_CMD=python"

echo [1/4] Checking Python installation (%PY_CMD%)...
%PY_CMD% --version
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Python 3.12-3.14 is not installed or not in your system PATH!
    echo Please install Python 3.14 from https://www.python.org/downloads/
    pause
    exit /b 1
)

echo.
echo [2/4] Checking Node.js / npm installation...
call npm.cmd --version >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Node.js / npm is not installed or not in your system PATH!
    echo Please install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)
call npm.cmd --version

echo.
echo [3/4] Installing Backend Python dependencies (MT5, FastAPI, PyArrow, Polars, Playwright)...
cd /d "%~dp0backend"
%PY_CMD% -m pip install --upgrade pip
%PY_CMD% -m pip install -r requirements.txt
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Failed to install Python dependencies!
    pause
    exit /b 1
)

echo.
echo [3b/4] Installing Playwright Chromium browser for Weltrade Safe Vault Bridge...
%PY_CMD% -m playwright install chromium

echo.
echo [4/4] Installing Frontend Node.js dependencies (React, Lightweight Charts, Lucide, Vite)...
cd /d "%~dp0frontend"
call npm.cmd install
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Failed to install Frontend Node.js dependencies!
    pause
    exit /b 1
)

echo.
echo [4b/4] Verifying Frontend Production Build...
call npm.cmd run build
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Frontend build verification failed!
    pause
    exit /b 1
)

color 0A
echo.
echo ============================================================================
echo    INSTALLATION COMPLETE!
echo    Run "start.bat" anytime to launch the Weltrade Trading Terminal.
echo ============================================================================
echo.
pause
