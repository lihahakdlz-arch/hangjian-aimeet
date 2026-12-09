$ErrorActionPreference = "Stop"
$env:HTTPS_PROXY = "http://127.0.0.1:7897"
$env:HTTP_PROXY = "http://127.0.0.1:7897"

Write-Host "1/2 打开专属浏览器，请分别登录【小红书】和【X (Twitter)】..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\social-local-sync.mjs" --login

Write-Host "2/2 登录态已保存！立即执行一次 0 Token 静默采集并发布..." -ForegroundColor Green
powershell -ExecutionPolicy Bypass -File "D:\ai工作区\Gemini\杭见\一键抓取并发布.ps1"
