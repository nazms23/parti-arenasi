@echo off
chcp 65001 >nul
echo Parti Arenası başlatılıyor...
start "" "http://localhost:3081"
node "%~dp0server.js"
pause
