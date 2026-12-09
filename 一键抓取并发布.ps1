$ErrorActionPreference = "Stop"
$env:HTTPS_PROXY = "http://127.0.0.1:7897"
$env:HTTP_PROXY = "http://127.0.0.1:7897"
$env:NETLIFY_AUTH_TOKEN = [Environment]::GetEnvironmentVariable("NETLIFY_AUTH_TOKEN", "User")

Write-Host "1/3 正在多源采集杭州 AI 活动..." -ForegroundColor Cyan
node --use-env-proxy "D:\ai工作区\Gemini\杭见\crawler\run.mjs"

Write-Host "2/3 正在生成前端实时数据..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\build-bundle.mjs"

Write-Host "3/3 正在发布到正式 Netlify 站点..." -ForegroundColor Cyan
node --use-env-proxy "D:\ai工作区\Gemini\杭见\crawler\deploy-netlify.mjs" "D:\ai工作区\Gemini\杭见\site" "aimeet-hz"