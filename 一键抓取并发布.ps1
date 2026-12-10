$ErrorActionPreference = "Stop"

# 仅在本机代理端口 7897 可用时启用代理，避免代理未开时导致国内源全部 HTTP 0 失败
$proxyReady = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $iar = $tcp.BeginConnect("127.0.0.1", 7897, $null, $null)
  if ($iar.AsyncWaitHandle.WaitOne(300, $false) -and $tcp.Connected) { $proxyReady = $true }
  $tcp.Close()
} catch {}

if ($proxyReady) {
  $env:HTTPS_PROXY = "http://127.0.0.1:7897"
  $env:HTTP_PROXY = "http://127.0.0.1:7897"
  $env:NO_PROXY = "lianpu.com,huodongxing.com,waytoagi.com,trae.cn,segmentfault.com,qishifu.ai,modelscope.cn,cloud.tencent.com,ccf.org.cn,xiaohongshu.com"
} else {
  Remove-Item Env:HTTPS_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:HTTP_PROXY -ErrorAction SilentlyContinue
  Write-Host "⚠️ 未检测到本机代理 127.0.0.1:7897，国内源将走直连模式..." -ForegroundColor Yellow
}

$env:NETLIFY_AUTH_TOKEN = [Environment]::GetEnvironmentVariable("NETLIFY_AUTH_TOKEN", "User")
$env:X_AUTH_TOKEN = [Environment]::GetEnvironmentVariable("X_AUTH_TOKEN", "User")
$env:X_CT0 = [Environment]::GetEnvironmentVariable("X_CT0", "User")

Write-Host "1/4 正在 0 Token 静默同步小红书 & X (Twitter) 实采数据..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\social-local-sync.mjs"

Write-Host "2/4 正在多源采集杭州 AI 活动（9 源全量）..." -ForegroundColor Cyan
node --use-env-proxy "D:\ai工作区\Gemini\杭见\crawler\run.mjs"

Write-Host "3/4 正在生成前端实时数据..." -ForegroundColor Cyan
node "D:\ai工作区\Gemini\杭见\crawler\build-bundle.mjs"

Write-Host "4/4 正在推送到 GitHub 并自动发布到 GitHub Pages..." -ForegroundColor Cyan
Set-Location "D:\ai工作区\Gemini\杭见"
git add data/events-live.json data/crawl-report.json data/xhs-events.json data/x-events.json site/data-live.js preview-v3/data-bundle.js 2>$null
$staged = git diff --cached --name-only
if ($staged) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm"
  git commit -m "chore(data): sync $ts crawl and publish to GitHub Pages"
  git push origin main
  Write-Host "✅ 已推送至 GitHub！GitHub Pages 将在约 30 秒内完成更新：https://lihahakdlz-arch.github.io/hangjian-aimeet/" -ForegroundColor Green
} else {
  Write-Host "ℹ️ 本轮活动数据无变化，无需重复推送。" -ForegroundColor Gray
}
