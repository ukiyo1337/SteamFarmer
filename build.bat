@echo off
rem ASCII only on purpose: cmd.exe can misread batch files that contain other characters.
cd /d "%~dp0"
if not exist package.json goto nofiles
where node >nul 2>nul || goto nonode
node -e "const v=process.versions.node.split('.');process.exit(+v[0]>22||(+v[0]==22&&+v[1]>=12)?0:1)" || goto oldnode

echo Step 1 of 2: downloading components. This takes a few minutes, please wait...
node -v > build-log.txt
call npm ci >> build-log.txt 2>&1 || goto fail
echo Step 2 of 2: building the installer...
call npm run build >> build-log.txt 2>&1 || goto fail
if not exist "dist\SteamFarmer-Setup-*.exe" goto fail

echo.
echo DONE. Run SteamFarmer-Setup from the dist folder that opens now.
start "" "dist"
pause
exit /b 0

:nofiles
echo ERROR: package.json is not next to this file.
echo Unpack the whole ZIP into a folder first, then run build.bat from that folder.
goto end

:nonode
echo ERROR: Node.js is not installed.
echo Install the LTS version from https://nodejs.org and run build.bat again.
start "" "https://nodejs.org"
goto end

:oldnode
echo ERROR: your Node.js is too old, version 22.12 or newer is required. You have:
node -v
echo Install the LTS version from https://nodejs.org and run build.bat again.
start "" "https://nodejs.org"
goto end

:fail
echo.
echo ERROR: the build failed. The log opens now: send the file build-log.txt to Claude.
start "" notepad build-log.txt

:end
pause
exit /b 1
