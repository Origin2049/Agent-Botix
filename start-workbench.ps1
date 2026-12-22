$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '未找到 Node.js，请先安装 Node.js 20 或更高版本。' -ForegroundColor Red
  exit 1
}

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  Write-Host '未找到 pnpm，请先运行：npm install -g pnpm' -ForegroundColor Red
  exit 1
}

if (-not (Test-Path -LiteralPath 'node_modules')) {
  Write-Host '首次启动：正在安装依赖…' -ForegroundColor Cyan
  pnpm install
}

if (-not (Test-Path -LiteralPath 'dist\index.html')) {
  Write-Host '首次启动：正在构建工作台…' -ForegroundColor Cyan
  pnpm build
}

Write-Host ''
Write-Host 'Agent Bot 工作台已准备就绪：http://127.0.0.1:8787' -ForegroundColor Green
Write-Host '按 Ctrl + C 可以停止服务。'
Write-Host ''
pnpm start
