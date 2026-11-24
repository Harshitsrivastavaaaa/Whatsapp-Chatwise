@echo off
title WhatsApp Chatwise
cd /d "%~dp0"
echo Starting WhatsApp Chatwise on http://localhost:3000 ...
start "" "http://localhost:3000/app"
call npm start
pause
