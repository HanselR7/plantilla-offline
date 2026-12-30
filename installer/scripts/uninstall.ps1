#Requires -RunAsAdministrator
param(
    [string]$InstallDir = 'C:\PlantillaOffline',
    [switch]$RemoveData
)
Start-Transcript -Path (Join-Path $env:TEMP 'plantilla-uninstall.log') -Force | Out-Null
$ErrorActionPreference = 'Continue'
$svcName = 'PlantillaServer'
$pgService = 'plantilla-postgres'

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }

# Detiene un servicio, espera hasta $seconds y, si sigue vivo, mata su proceso.
function Stop-ServiceHard([string]$name, [int]$seconds = 90) {
    $svc = Get-Service -Name $name -ErrorAction SilentlyContinue
    if (-not $svc) { return }
    if ($svc.Status -ne 'Stopped') {
        try { Stop-Service -Name $name -Force -NoWait -ErrorAction Stop } catch { }
        for ($i = 0; $i -lt $seconds; $i++) {
            $svc.Refresh()
            if ($svc.Status -eq 'Stopped') { return }
            Start-Sleep -Seconds 1
        }
        $svcPid = (Get-CimInstance Win32_Service -Filter "Name='$name'").ProcessId
        if ($svcPid -and $svcPid -ne 0) {
            Write-Warning "$name no se detuvo a tiempo; se fuerza el cierre del proceso $svcPid"
            & taskkill.exe /PID $svcPid /T /F | Out-Null
            Start-Sleep -Seconds 3
        }
    }
}

Unregister-ScheduledTask -TaskName 'PlantillaRegenCert' -Confirm:$false -ErrorAction SilentlyContinue

Step 'Deteniendo el servidor'
Stop-ServiceHard $svcName
$svcExe = Join-Path $InstallDir "service\$svcName.exe"
if (Test-Path $svcExe) { & $svcExe uninstall | Out-Null }
if (Get-Service -Name $svcName -ErrorAction SilentlyContinue) { & sc.exe delete $svcName | Out-Null }

# WildFly puede dejar procesos java sueltos que bloquean la carpeta.
Get-CimInstance Win32_Process -Filter "Name='java.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -like "$InstallDir*" } |
    ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F | Out-Null }

Step 'Quitando reglas de firewall y certificado de confianza'
Get-NetFirewallRule -DisplayName 'Plantilla Offline (HTTP/HTTPS)' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
$tp = Join-Path $InstallDir 'ca-thumbprint.txt'
if (Test-Path $tp) {
    Remove-Item "Cert:\LocalMachine\Root\$((Get-Content $tp).Trim())" -ErrorAction SilentlyContinue
}

if (-not $RemoveData) {
    Write-Host 'Servicio y reglas eliminados. Los datos (base de datos y archivos) se conservan.'
    return
}

Step 'Desinstalando PostgreSQL'
Stop-ServiceHard $pgService
Get-Process -Name postgres -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
$pgUninstall = Join-Path $InstallDir 'pgsql\uninstall-postgresql.exe'
if (Test-Path $pgUninstall) {
    $u = Start-Process $pgUninstall -ArgumentList '--mode', 'unattended' -PassThru
    if (-not $u.WaitForExit(180000)) { Stop-Process -Id $u.Id -Force -ErrorAction SilentlyContinue }
}
# Respaldo: si sigue el servicio, se detiene, se cierran sus procesos y se borra.
if (Get-Service -Name $pgService -ErrorAction SilentlyContinue) {
    Stop-ServiceHard $pgService 30
    Get-Process -Name postgres -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    & sc.exe delete $pgService | Out-Null
}

Step 'Borrando archivos'
for ($i = 0; $i -lt 5; $i++) {
    Get-ChildItem $InstallDir -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike 'unins*' -and $_.Name -ne 'scripts' } |
        Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    $left = Get-ChildItem $InstallDir -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike 'unins*' -and $_.Name -ne 'scripts' }
    if (-not $left) { break }
    Start-Sleep -Seconds 3
}
if ($left) {
    Write-Warning "No se pudo borrar: $($left.Name -join ', '). Reinicia el equipo y borra la carpeta a mano."
} else {
    Write-Host 'Instalación y datos eliminados.' -ForegroundColor Green
}
Stop-Transcript | Out-Null