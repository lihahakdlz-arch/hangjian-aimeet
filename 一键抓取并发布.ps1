$ErrorActionPreference = "Stop"
$env:HTTPS_PROXY = "http://127.0.0.1:7897"
$env:HTTP_PROXY = "http://127.0.0.1:7897"
$env:NETLIFY_AUTH_TOKEN = [Environment]::GetEnvironmentVariable("NETLIFY_AUTH_TOKEN", "User")
$env:X_AUTH_TOKEN = [Environment]::GetEnvironmentVariable("X_AUTH_TOKEN", "User")
$env:X_CT0 = [Environment]::GetEnvironmentVariable("X_CT0", "User")

Write-Host "1/4 正在 0 Token 静默同步小红书 & X (Twitter) 实采数据..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\social-local-sync.mjs"

Write-Host "2/4 正在多源采集杭州 AI 活动（9 源全量）..." -ForegroundColor Cyan
node --use-env-proxy "D:\ai工作区\Gemini\杭见\crawler\run.mjs"

Write-Host "3/4 正在生成前端实时数据..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\build-bundle.mjs"

Write-Host "4/4 正在发布到正式 Netlify 站点..." -ForegroundColor Cyan
node --use-env-proxy "D:\ai工作区\Gemini\杭见\crawler\deploy-netlify.mjs" "D:\ai工作区\Gemini\杭见\site" "aimeet-hz"
