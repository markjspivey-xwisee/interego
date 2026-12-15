@echo off
setlocal
cd /d "%~dp0"
if not defined VISUAL_PYTHON if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" set "VISUAL_PYTHON=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if not defined VISUAL_PYTHON set "VISUAL_PYTHON=python"
"%VISUAL_PYTHON%" -B -X utf8 main.py serve --open
if errorlevel 1 pause
