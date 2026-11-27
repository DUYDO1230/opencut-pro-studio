@echo off
title OpenCut Pro Studio - Stop Services
color 0C
powershell -NoProfile -ExecutionPolicy Bypass -File "c:\capcut\scripts\stop_standalone.ps1"
timeout /t 3 >nul
