@echo off
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not exist "開始遊玩.html" (
  echo 找不到「開始遊玩.html」。請完整解壓縮下載的 ZIP，再開啟此檔案。
  pause
  exit /b 1
)
start "" "%~dp0開始遊玩.html"
if errorlevel 1 (
  echo 請用瀏覽器直接開啟資料夾中的「開始遊玩.html」。
  pause
  exit /b 1
)
