param(
    [string]$Mensaje = "Flujo automatico Iniciar y sincronizacion con Neon"
)

Set-Location "C:\estacion-horizon"

# Asegura que Referencias/ quede ignorada para no subir carpetas pesadas
if (-not (Test-Path ".\.gitignore")) {
    New-Item -Path ".\.gitignore" -ItemType File | Out-Null
}
$gitignoreContenido = Get-Content ".\.gitignore" -Raw -ErrorAction SilentlyContinue
if ($gitignoreContenido -notmatch "(?m)^Referencias/?$") {
    Add-Content -Path ".\.gitignore" -Value "`nReferencias/"
}

git rm -r --cached Referencias 2>$null
git add .
git commit -m $Mensaje
git push -u origin main
git status