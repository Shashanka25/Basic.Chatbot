# Start JARVIS (backend + frontend) in separate windows
Write-Host ""
Write-Host "  ██╗ █████╗ ██████╗ ██╗   ██╗██╗███████╗" -ForegroundColor Magenta
Write-Host "     ██╔══██╗██╔══██╗██║   ██║██║██╔════╝" -ForegroundColor Magenta
Write-Host "     ███████║██████╔╝██║   ██║██║███████╗" -ForegroundColor Magenta
Write-Host "     ██╔══██║██╔══██╗╚██╗ ██╔╝██║╚════██║" -ForegroundColor Magenta
Write-Host "     ██║  ██║██║  ██║ ╚████╔╝ ██║███████║" -ForegroundColor Magenta
Write-Host "     ╚═╝  ╚═╝╚═╝  ╚═╝  ╚═══╝  ╚═╝╚══════╝" -ForegroundColor Magenta
Write-Host "  Voice AI Assistant" -ForegroundColor DarkMagenta
Write-Host ""

$root = $PSScriptRoot

# ── Check for .env ───────────────────────────────────────────────────────────
$envFile = Join-Path $root ".env"
if (-not (Test-Path $envFile)) {
    Write-Host "  [SETUP] No .env file found." -ForegroundColor Yellow
    Write-Host "  Copying .env.example → .env" -ForegroundColor Yellow
    Copy-Item (Join-Path $root ".env.example") $envFile
    Write-Host "  ⚠  Open .env and set your GEMINI_API_KEY, then re-run this script." -ForegroundColor Red
    Write-Host ""
    Pause
    exit 1
}

# ── Start Backend ─────────────────────────────────────────────────────────────
Write-Host "  [1/2] Starting Python backend..." -ForegroundColor Cyan
$backendDir = Join-Path $root "backend"
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$backendDir'; Write-Host 'JARVIS Backend' -ForegroundColor Cyan; python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"
) -WindowStyle Normal

Start-Sleep -Seconds 2

# ── Start Frontend ────────────────────────────────────────────────────────────
Write-Host "  [2/2] Starting Vite frontend..." -ForegroundColor Cyan
$frontendDir = Join-Path $root "frontend"
Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$frontendDir'; Write-Host 'JARVIS Frontend' -ForegroundColor Magenta; node node_modules/vite/bin/vite.js"
) -WindowStyle Normal

Start-Sleep -Seconds 3

# ── Open browser ──────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "  ✓ JARVIS is starting!" -ForegroundColor Green
Write-Host "  → Frontend:  http://localhost:5173" -ForegroundColor White
Write-Host "  → Backend:   http://localhost:8000" -ForegroundColor White
Write-Host ""

Start-Process "http://localhost:5173"
