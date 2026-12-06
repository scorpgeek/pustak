@echo off
title Pustak - local server
cd /d "%~dp0"
echo.
echo  Starting Pustak at http://localhost:8000
echo  Keep this window open while you use the app. Close it to stop.
echo.
start "" http://localhost:8000/index.html
where python >nul 2>nul && (python -m http.server 8000 & goto :eof)
where py >nul 2>nul && (py -m http.server 8000 & goto :eof)
where npx >nul 2>nul && (npx --yes serve -l 8000 . & goto :eof)
echo  Could not find Python or Node.js.
echo  Install Python (free) from https://www.python.org/downloads/ - tick "Add python.exe to PATH" - then run this again.
pause
