@echo off
title Snowcow Dev Tester (Live Sync)
node "%~dp0dev-tester\launch-tester.js" %*
if errorlevel 1 (
  echo.
  echo [Snowcow Tester] Exited with an error. Press any key to close...
  pause >nul
)
