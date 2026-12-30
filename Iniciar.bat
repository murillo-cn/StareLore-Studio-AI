@echo off
chcp 65001 >nul
title StareLore Studio
cd /d "%~dp0"
where node >nul 2>nul || goto semnode
node scripts\estudio.mjs
if errorlevel 1 pause
exit /b
:semnode
echo O StareLore Studio precisa do Node.js.
choice /c SN /m "Instalar agora pelo Windows (winget)"
if errorlevel 2 exit /b
winget install --id OpenJS.NodeJS.LTS -e
echo Feche esta janela e abra o Iniciar de novo.
pause
