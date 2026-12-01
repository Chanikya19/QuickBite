$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

$backend = Start-Process -FilePath "python" -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $root -PassThru -WindowStyle Hidden
$frontend = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev -- --host 127.0.0.1 --port 5173" -WorkingDirectory "$root\frontend" -PassThru -WindowStyle Hidden

try {
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        try {
            $h = Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" -UseBasicParsing -TimeoutSec 2
            $f = Invoke-WebRequest -Uri "http://127.0.0.1:5173" -UseBasicParsing -TimeoutSec 2
            if ($h.StatusCode -eq 200 -and $f.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    if (-not $ready) {
        throw "Backend or Frontend failed to become ready in 45s"
    }
    Write-Host "Servers ready. Running Playwright E2E tests..."
    Push-Location "$root\frontend"
    npx playwright test --reporter=list
    $code = $LASTEXITCODE
    Pop-Location
    exit $code
}
finally {
    if ($backend -and -not $backend.HasExited) { Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue }
    if ($frontend -and -not $frontend.HasExited) {
        cmd /c "taskkill /PID $($frontend.Id) /T /F" | Out-Null
    }
}
