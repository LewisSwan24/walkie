@echo off
rem Opens walkie (the bridge) in Windows Terminal, in this folder, and keeps the window open after it stops.
rem Arguments pass through: walkie.cmd --codec adpcm. Stop any other walkie first: only one program can hold the S3's port.
rem "%~dp0." and not "%~dp0": a path ending in a backslash would escape the closing quote.
rem PowerShell 7 and Windows Terminal do not come with every Windows: without them the PowerShell that is there and a plain window do.
setlocal
set "shell=pwsh"
where pwsh >nul 2>nul || set "shell=powershell"
where wt >nul 2>nul && goto terminal
start "walkie" /d "%~dp0." %shell% -NoExit -Command "node bridge/bin/walkie.js %*"
goto :eof
:terminal
wt -d "%~dp0." %shell% -NoExit -Command "node bridge/bin/walkie.js %*"
