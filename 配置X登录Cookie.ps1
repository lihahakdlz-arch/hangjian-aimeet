$ErrorActionPreference = "Stop"

Write-Host "=== 杭见 AIMEET · 一次性配置 X (Twitter) Cookie（绕过新浏览器登录风控）===" -ForegroundColor Cyan
Write-Host "操作步骤（10 秒搞定）："
Write-Host "1. 在你平时已经登录 X 的浏览器里打开 https://x.com"
Write-Host "2. 按 F12 -> 顶部点 Application (应用) -> 左侧 Cookies -> https://x.com"
Write-Host "3. 分别复制 auth_token 和 ct0 的 Value 粘贴到下面："
Write-Host ""

$authToken = (Read-Host "请粘贴 auth_token").Trim()
$ct0 = (Read-Host "请粘贴 ct0").Trim()

if (-not $authToken -or -not $ct0) {
  Write-Host "❌ auth_token 或 ct0 不能为空，已取消。" -ForegroundColor Red
  exit 1
}

[Environment]::SetEnvironmentVariable("X_AUTH_TOKEN", $authToken, "User")
[Environment]::SetEnvironmentVariable("X_CT0", $ct0, "User")
Write-Host "✅ 已保存到本机用户环境变量（不落盘到代码仓库，安全不泄露）！" -ForegroundColor Green
Write-Host "正在立即测试 X 实时抓取并发布到 Netlify..." -ForegroundColor Cyan

powershell -ExecutionPolicy Bypass -File "D:\ai工作区\Gemini\杭见\一键抓取并发布.ps1"
