@echo off
setlocal
title Jackbox lokalt
cd /d "%~dp0"

if not exist "%~dp0scripts\Start-LocalGame.ps1" (
    echo Startskriptet saknas.
    pause
    exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Start-LocalGame.ps1" -OpenBrowser %*
set "exitCode=%errorlevel%"
if not "%exitCode%"=="0" (
    echo.
    echo Jackbox kunde inte starta. Se felmeddelandet ovan.
    pause
)
exit /b %exitCode%
