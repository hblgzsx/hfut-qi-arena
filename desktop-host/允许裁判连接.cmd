@echo off
chcp 65001 >nul
powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0允许裁判连接.ps1"
