@echo off
title Download AI models - WhatsApp Chatwise
cd /d "%~dp0.."
node --env-file-if-exists=.env scripts\download-models.js %*
echo.
pause
