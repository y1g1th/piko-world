@echo off
title PikoHaven RP - Baslatici
echo ==========================================
echo   PikoHaven RP 3D Baslatiliyor...
echo ==========================================
cd /d "%~dp0"

start "PikoHaven Multiplayer Sunucu" cmd /k "npm.cmd --prefix server run dev"
start "PikoHaven Oyun Istemcisi" cmd /k "npm.cmd --prefix client run dev"

timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5290/"
echo Oyun tarayicida acildi: http://127.0.0.1:5290/
