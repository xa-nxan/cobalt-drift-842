# Weltrade Trading Terminal - PowerShell Dependency Installer
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Definition

Write-Host "============================================================================" -ForegroundColor Cyan
Write-Host "   WELTRADE SYNTHETICS TRADING TERMINAL - FULL DEPENDENCY INSTALLER" -ForegroundColor Cyan
Write-Host "============================================================================" -ForegroundColor Cyan
Write-Host ""

$PyExe = "python"
$PyArgs = @()
foreach ($ver in @("-3.14", "-3.13", "-3.12")) {
    try {
        & py $ver --version 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            $PyExe = "py"
            $PyArgs = @($ver)
            break
        }
    } catch {}
}

Write-Host "[1/4] Checking Python installation ($PyExe $($PyArgs -join ' '))..." -ForegroundColor Yellow
& $PyExe @PyArgs --version

Write-Host ""
Write-Host "[2/4] Checking Node.js & npm installation..." -ForegroundColor Yellow
node --version
npm.cmd --version

Write-Host ""
Write-Host "[3/4] Installing Backend Python packages (MetaTrader5, FastAPI, PyArrow, Polars, Playwright)..." -ForegroundColor Yellow
Set-Location (Join-Path $RootDir "backend")
& $PyExe @PyArgs -m pip install --upgrade pip
& $PyExe @PyArgs -m pip install -r requirements.txt

Write-Host ""
Write-Host "[3b/4] Installing Playwright Chromium for Weltrade Safe Vault automation..." -ForegroundColor Yellow
& $PyExe @PyArgs -m playwright install chromium

Write-Host ""
Write-Host "[4/4] Installing Frontend Node.js packages (React, Lightweight Charts, Lucide, Vite)..." -ForegroundColor Yellow
Set-Location (Join-Path $RootDir "frontend")
npm.cmd install

Write-Host ""
Write-Host "[4b/4] Verifying Frontend build..." -ForegroundColor Yellow
npm.cmd run build

Set-Location $RootDir
Write-Host ""
Write-Host "============================================================================" -ForegroundColor Green
Write-Host "   INSTALLATION COMPLETE! Run .\start.bat to launch the app." -ForegroundColor Green
Write-Host "============================================================================" -ForegroundColor Green
