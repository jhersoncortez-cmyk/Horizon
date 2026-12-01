param(
    [Parameter(Mandatory = $true)]
    [string]$DatabaseUrl,

    [string]$FotoPrueba = ""
)

Set-Location "C:\estacion-horizon"

if (Test-Path ".\venv\Scripts\Activate.ps1") {
    . .\venv\Scripts\Activate.ps1
}

$env:DATABASE_URL = $DatabaseUrl

Write-Host "1) Arrancando server.py en puerto 5000..." -ForegroundColor Cyan
$srv = Start-Process -FilePath "python" -ArgumentList ".\server.py" -WorkingDirectory "C:\estacion-horizon" -PassThru

Write-Host "2) Arrancando servidor web estatico en puerto 5500..." -ForegroundColor Cyan
$web = Start-Process -FilePath "python" -ArgumentList "-m", "http.server", "5500" -WorkingDirectory "C:\estacion-horizon" -PassThru

Start-Sleep -Seconds 2

Write-Host "3) Consultando /api/health..." -ForegroundColor Cyan
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/health" | ConvertTo-Json
} catch {
    Write-Warning "No se pudo consultar /api/health todavia."
}

if ($FotoPrueba -ne "" -and (Test-Path $FotoPrueba -PathType Leaf)) {
    Write-Host "4) Enviando deteccion de prueba con: $FotoPrueba" -ForegroundColor Cyan
    python .\puente_vision_sensores.py --foto "$FotoPrueba"
}

Start-Process "http://127.0.0.1:5500/index.html"

Write-Host ""
Write-Host "Todo arriba. Presiona ENTER aqui cuando quieras detener server.py y el puerto 5500..." -ForegroundColor Green
Read-Host

foreach ($proc in @($srv, $web)) {
    if ($proc -and -not $proc.HasExited) {
        Stop-Process -Id $proc.Id -Force
    }
}