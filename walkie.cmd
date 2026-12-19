@echo off
rem Opens walkie (the bridge) in Windows Terminal, in this folder, and keeps the window open after it stops.
rem Arguments pass through: walkie.cmd --codec adpcm. Stop any other walkie first: only one program can hold the S3's port.
rem "%~dp0." and not "%~dp0": a path ending in a backslash would escape the closing quote.
wt -d "%~dp0." pwsh -NoExit -Command "node bridge/bin/walkie.js %*"
