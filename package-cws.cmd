@echo off
title Snowcow Chrome Web Store Packager
node "%~dp0dev-tester\package-cws.js" %*
echo.
pause
