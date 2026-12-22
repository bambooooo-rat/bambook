@echo off
chcp 65001 >nul
setlocal
REM Bambook 一鍵發布：建立索引與短網址頁面 → 驗證 → 列出要送出的檔案、確認 → commit → push。
REM 平常用 GitHub Desktop 也可以（commit 時 hook 會自動建索引），這個檔給不想開 GitHub Desktop 的時候用。
cd /d "%~dp0"
set PYTHONIOENCODING=utf-8

echo.
echo ===== Bambook 發布 =====
echo.

".venv\Scripts\python.exe" tools\build-index.py
if errorlevel 1 goto failed
".venv\Scripts\python.exe" tools\validate-content.py
if errorlevel 1 goto failed

for /f "delims=" %%i in ('git status --porcelain') do goto haschanges
echo.
echo 沒有要送出的變動。
pause
exit /b 0

:haschanges
echo.
echo 這次會送出這些檔案（M 修改、D 刪除、?? 新增）：
echo.
git -c core.quotepath=false status --short -uall
echo.
set "OK="
set /p "OK=確定全部送出嗎？輸入 Y 繼續，其他任何鍵取消："
if /i not "%OK%"=="Y" goto cancelled

set "MSG="
set /p "MSG=這次改了什麼（直接按 Enter 用「更新內容」）："
if "%MSG%"=="" set "MSG=更新內容"

git add -A
git commit -m "%MSG%"
if errorlevel 1 goto failed
git push
if errorlevel 1 goto failed

echo.
echo 完成，網站大約一分鐘後更新。
pause
exit /b 0

:cancelled
echo.
echo 已取消，沒有 commit。不想送出的檔案先移走，再執行一次。
pause
exit /b 1

:failed
echo.
echo 沒有完成，請看上面的訊息。
pause
exit /b 1
