# Start both QuickBite FastAPI backend and React Vite frontend for local development
$root = Split-Path -Parent $PSScriptRoot
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"
Write-Host "QuickBite starting: Frontend http://localhost:5173 | Backend http://127.0.0.1:8000/docs"
