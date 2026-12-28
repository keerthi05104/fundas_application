param(
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

# Always run from ai-service/ and always use its dedicated Python 3.12 venv
# (avoids accidentally using the root FundasImg\.venv Python 3.13 environment).
$ServiceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvPython = Join-Path $ServiceDir ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    throw "Expected Python 3.12 virtual environment not found at: $VenvPython"
}

Push-Location $ServiceDir
try {
    $ver = & $VenvPython -c "import sys, torch; print(f'Python {sys.version.split()[0]} | torch {torch.__version__}')"
    Write-Host "Starting FundasImg AI Inference Service ($ver) on http://${BindHost}:${Port}"
    & $VenvPython -m uvicorn app.main:app --host $BindHost --port $Port
}
finally {
    Pop-Location
}
