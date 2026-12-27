param(
    [Parameter(Position = 0)]
    [ValidateSet("help", "db-up", "db-down", "migrate", "seed", "reset-db", "backend-dev", "frontend-dev", "lint", "typecheck", "test", "build")]
    [string]$Task = "help"
)

$Root = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    $VenvPython = "python"
}

switch ($Task) {
    "help" {
        Write-Host "Usage: .\scripts\tasks.ps1 <task>"
        Write-Host "Tasks: db-up, db-down, migrate, seed, reset-db, backend-dev, frontend-dev, lint, typecheck, test, build"
    }
    "db-up" { docker compose up -d postgres }
    "db-down" { docker compose down }
    "migrate" {
        Push-Location $BackendDir
        try { & $VenvPython -m alembic upgrade head } finally { Pop-Location }
    }
    "seed" {
        Push-Location $BackendDir
        try { & $VenvPython -m app.scripts.seed } finally { Pop-Location }
    }
    "reset-db" {
        Push-Location $BackendDir
        try {
            & $VenvPython -m alembic upgrade head
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            & $VenvPython -m app.scripts.seed --reset
        } finally { Pop-Location }
    }
    "backend-dev" {
        Push-Location $BackendDir
        try { & $VenvPython -m uvicorn app.main:app --reload --port 8000 } finally { Pop-Location }
    }
    "frontend-dev" {
        Push-Location $FrontendDir
        try { npm run dev } finally { Pop-Location }
    }
    "lint" {
        Push-Location $BackendDir
        try {
            & $VenvPython -m ruff check .
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            & $VenvPython -m ruff format --check .
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
        Push-Location $FrontendDir
        try {
            npm run lint
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
            npm run format:check
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
    }
    "typecheck" {
        Push-Location $BackendDir
        try {
            & $VenvPython -m mypy app tests
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
        Push-Location $FrontendDir
        try {
            npm run typecheck
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
    }
    "test" {
        Push-Location $BackendDir
        try {
            & $VenvPython -m pytest --cov=app --cov-fail-under=70
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
        Push-Location $FrontendDir
        try {
            npm test
            if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        } finally { Pop-Location }
    }
    "build" {
        Push-Location $FrontendDir
        try { npm run build } finally { Pop-Location }
    }
}
