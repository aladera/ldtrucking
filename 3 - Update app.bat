@echo off
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1
