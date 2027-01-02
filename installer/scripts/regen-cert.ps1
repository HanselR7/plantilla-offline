#Requires -RunAsAdministrator
param(
    [string]$InstallDir = 'C:\PlantillaOffline',
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
$svcName = 'PlantillaServer'
$certDir = Join-Path $InstallDir 'certs'
$ipsFile = Join-Path $certDir 'ips.txt'
$log = Join-Path $InstallDir 'regen-cert.log'

function Log($t) { "$(Get-Date -Format s) $t" | Add-Content -Path $log -Encoding utf8 }

function Stop-ServiceHard([string]$name, [int]$seconds = 90) {
    $svc = Get-Service -Name $name -ErrorAction SilentlyContinue
    if (-not $svc -or $svc.Status -eq 'Stopped') { return }
    try { Stop-Service -Name $name -Force -NoWait -ErrorAction Stop } catch { }
    for ($i = 0; $i -lt $seconds; $i++) {
        $svc.Refresh()
        if ($svc.Status -eq 'Stopped') { return }
        Start-Sleep -Seconds 1
    }
    $p = (Get-CimInstance Win32_Service -Filter "Name='$name'").ProcessId
    if ($p) { & taskkill.exe /PID $p /T /F | Out-Null; Start-Sleep -Seconds 3 }
}

function Wait-Health {
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $r = Invoke-RestMethod -Uri 'http://localhost:8080/plantilla-api/api/health' -TimeoutSec 3
            if ($r.status -eq 'UP') { return $true }
        } catch { }
        Start-Sleep -Seconds 3
    }
    return $false
}

function Get-MainIp {
    $c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.IPv4Address } | Select-Object -First 1
    if ($c) { return $c.IPv4Address[0].IPAddress }
    return $env:COMPUTERNAME
}

try {
    if (-not (Get-Service -Name $svcName -ErrorAction SilentlyContinue)) { return }

    # Deja que el DHCP termine de asignar la IP antes de comparar.
    if (-not $Force) { Start-Sleep -Seconds 20 }

    $ips = @(Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
        Select-Object -ExpandProperty IPAddress | Sort-Object)
    $current = $ips -join ','
    $saved = if (Test-Path $ipsFile) { (Get-Content $ipsFile -Raw).Trim() } else { '' }
    if (-not $Force -and $current -eq $saved) { return }

    Log "IPs cambiadas: '$saved' -> '$current'. Regenerando certificado."

    $svcXml = Join-Path $InstallDir "service\$svcName.xml"
    $m = [regex]::Match((Get-Content $svcXml -Raw), 'PLANTILLA_KEYSTORE_PASSWORD"\s+value="([^"]+)"')
    if (-not $m.Success) { throw 'No se encontró la clave del keystore en el servicio' }
    $ksPass = $m.Groups[1].Value

    $jre = Join-Path $InstallDir 'jre'
    $cfgDir = Join-Path $InstallDir 'wildfly\standalone\configuration'
    & (Join-Path $PSScriptRoot 'make-certs.ps1') -OutDir $certDir -Ips $ips `
        -Hostnames @('localhost', $env:COMPUTERNAME, "$($env:COMPUTERNAME).local") -KeystorePassword $ksPass `
        -Keytool (Join-Path $jre 'bin\keytool.exe') -ReuseCa | Out-Null

    Stop-ServiceHard $svcName
    Copy-Item (Join-Path $certDir 'plantilla.p12') $cfgDir -Force
    Remove-Item (Join-Path $certDir 'plantilla.p12'), (Join-Path $certDir 'plantilla-ca.crt') -Force -ErrorAction SilentlyContinue
    Start-Service $svcName
    if (-not (Wait-Health)) { Log 'El servidor no respondió tras regenerar el certificado' }

    $addr = Get-MainIp
        $desk = [Environment]::GetFolderPath('CommonDesktopDirectory')
    [IO.File]::WriteAllText((Join-Path $desk 'Plantilla Offline.url'),
        "[InternetShortcut]`r`nURL=https://$($env:COMPUTERNAME).local`:8443/plantilla-api/`r`n")

    Set-Content -Path $ipsFile -Value $current -Encoding ascii
    Log "Certificado regenerado. Dirección principal: $addr"
} catch {
    Log "ERROR: $($_.Exception.Message)"
    throw
}