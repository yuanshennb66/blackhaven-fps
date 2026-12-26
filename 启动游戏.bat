@echo off
chcp 65001 >nul
title 黑港行动 BLACKHAVEN - 启动器
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 goto run_python

where py >nul 2>nul
if %errorlevel%==0 goto run_py

echo 未检测到 Python 3。请先安装 Python，或使用 Node 运行 "npm run preview" 后访问提示的地址。
pause
exit /b 1

:run_python
python serve_game.py
goto end

:run_py
py -3 serve_game.py

:end
if not %errorlevel%==0 pause
