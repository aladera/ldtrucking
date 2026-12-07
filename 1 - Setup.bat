@echo off
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File scripts\windows\setup.ps1
