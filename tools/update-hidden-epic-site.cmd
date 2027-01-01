@echo off
chcp 65001 >nul
setlocal
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js를 찾지 못했습니다. Node.js 설치 또는 PATH를 확인해 주세요.
  pause
  exit /b 1
)
node "%~dp0update-hidden-epic-site.cjs" %*
set "RESULT=%ERRORLEVEL%"
echo.
if not "%RESULT%"=="0" echo 갱신 작업이 중단되었습니다. 위 오류를 확인해 주세요.
pause
exit /b %RESULT%
