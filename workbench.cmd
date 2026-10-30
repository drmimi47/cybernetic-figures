@echo off
rem The Cybernetic Figures workbench in one window: API + UI, opened in the browser (`ke dev`, ADR 0113).
rem Double-click to start; Ctrl+C or closing the window stops both.
title Cybernetic Figures workbench
cd /d "%~dp0"
python -m uv run ke dev %*
if errorlevel 1 pause
