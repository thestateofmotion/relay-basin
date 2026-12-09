@echo off
setlocal
cd /d "%~dp0"
node server.cjs --open
if errorlevel 1 pause
