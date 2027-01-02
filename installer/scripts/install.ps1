#Requires -RunAsAdministrator
param(
    [string]$InstallDir = 'C:\PlantillaOffline',
    [string]$PayloadDir = (Join-Path $PSScriptRoot '..\payload'),
    [int]$PgPort = 5433,
    [switch]$Update
)
$ErrorActionPreference = 'Stop'
New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -Value 1 -PropertyType DWord -Force | Out-Null
$jbossCfgDir = Join-Path $PSScriptRoot '..\jboss'
$svcName = 'PlantillaServer'
$pgService = 'plantilla-postgres'

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }

function New-Secret([int]$bytes = 18) {
    $buf = New-Object byte[] $bytes
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $rng.GetBytes($buf)
    $rng.Dispose()
    ([Convert]::ToBase64String($buf)) -replace '[^A-Za-z0-9]', 'x'
}

function Get-Payload([string]$pattern) {
    $f = Get-ChildItem -Path $PayloadDir -Filter $pattern -File | Select-Object -First 1
    if (-not $f) { throw "Falta en payload: $pattern" }
    $f.FullName
}

# Los programas nativos escriben en stderr aunque no fallen; se decide por el código de salida.
function Invoke-Native([string]$exe, [string[]]$cmdArgs) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $exe @cmdArgs 2>&1 | ForEach-Object { Write-Host $_ }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    if ($code -ne 0) { throw "Falló ($code): $exe" }
}

function Expand-Single([string]$zip, [string]$dest) {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $tmp = Join-Path (Split-Path $dest -Qualifier) ("pl" + [guid]::NewGuid().ToString('N').Substring(0, 6))
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
    $inner = Get-ChildItem $tmp | Select-Object -First 1
    Move-Item $inner.FullName $dest
    Remove-Item $tmp -Recurse -Force
}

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

# IP principal (la de la puerta de enlace) para el acceso directo.
function Get-MainIp {
    $c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.IPv4Address } | Select-Object -First 1
    if ($c) { return $c.IPv4Address[0].IPAddress }
    return $env:COMPUTERNAME
}

function Write-Shortcut([string]$address) {
    $desk = [Environment]::GetFolderPath('CommonDesktopDirectory')
    $content = "[InternetShortcut]`r`nURL=https://$address`:8443/plantilla-api/`r`n"
    [IO.File]::WriteAllText((Join-Path $desk 'Plantilla Offline.url'), $content)
}

function Register-RegenTask {
    $taskName = 'PlantillaRegenCert'
    $script = Join-Path $InstallDir 'scripts\regen-cert.ps1'
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -InstallDir `"$InstallDir`""
    $t1 = New-ScheduledTaskTrigger -AtStartup
    $cls = Get-CimClass -ClassName MSFT_TaskEventTrigger -Namespace Root/Microsoft/Windows/TaskScheduler
    $t2 = New-CimInstance -CimClass $cls -ClientOnly
    $t2.Enabled = $true
    $t2.Subscription = '<QueryList><Query Id="0" Path="Microsoft-Windows-NetworkProfile/Operational"><Select Path="Microsoft-Windows-NetworkProfile/Operational">*[System[Provider[@Name=''Microsoft-Windows-NetworkProfile''] and EventID=10000]]</Select></Query></QueryList>'
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($t1, $t2) `
        -Principal $principal -Settings $settings -Force | Out-Null
}

# ---------------------------------------------------------------- ACTUALIZACIÓN
if (Get-Service -Name $svcName -ErrorAction SilentlyContinue) {
    if (-not $Update) { throw "Ya hay una instalación. Vuelve a ejecutar el instalador para actualizarla." }
    Step 'Actualizando la aplicación (los datos se conservan)'
    Stop-ServiceHard $svcName
    $wfU = Join-Path $InstallDir 'wildfly'
    $dep = Join-Path $wfU 'standalone\deployments'
    Get-ChildItem $dep -Filter 'plantilla-api.war*' -Force | Remove-Item -Recurse -Force
    Remove-Item (Join-Path $wfU 'standalone\tmp') -Recurse -Force -ErrorAction SilentlyContinue
    Copy-Item (Get-Payload 'plantilla-api.war') (Join-Path $dep 'plantilla-api.war')
    Start-Service $svcName
    if (-not (Wait-Health)) { Write-Warning "El servidor no respondió a tiempo. Revisa $wfU\standalone\log\server.log" }
    Register-RegenTask
    & (Join-Path $InstallDir 'scripts\regen-cert.ps1') -InstallDir $InstallDir -Force
    Write-Shortcut "$($env:COMPUTERNAME).local"
    Write-Host 'Actualización terminada.' -ForegroundColor Green
    exit 0
}

# ---------------------------------------------------------------- INSTALACIÓN NUEVA
Step 'Preparando carpetas y secretos'
New-Item -ItemType Directory -Force $InstallDir | Out-Null

function Get-OldEnv([string]$xmlPath, [string]$name) {
    $m = [regex]::Match((Get-Content $xmlPath -Raw), "name=`"$name`"\s+value=`"([^`"]*)`"")
    if ($m.Success) { return $m.Groups[1].Value }
    return $null
}

$oldXml = Join-Path $InstallDir 'service\PlantillaServer.xml'
$reuse = (Test-Path (Join-Path $InstallDir 'pgdata')) -and (Test-Path $oldXml)
$reuseCa = $reuse -and (Test-Path (Join-Path $InstallDir 'certs\ca.p12'))

if ($reuse) {
    Step 'Se encontraron datos de una instalación anterior: se conservan'
    $dbPass = Get-OldEnv $oldXml 'PLANTILLA_DB_PASSWORD'
    $ksPass = Get-OldEnv $oldXml 'PLANTILLA_KEYSTORE_PASSWORD'
    $setupToken = Get-OldEnv $oldXml 'PLANTILLA_SETUP_TOKEN'
    if (-not $dbPass -or -not $ksPass) { throw 'No se pudieron leer las claves de la instalación anterior.' }
    if (-not $setupToken) { $setupToken = New-Secret 6 }
    $pgSuper = $null
    Remove-Item (Join-Path $InstallDir 'jre') -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $InstallDir 'wildfly') -Recurse -Force -ErrorAction SilentlyContinue
} else {
    $pgSuper = New-Secret
    $dbPass = New-Secret
    $ksPass = New-Secret
    $setupToken = New-Secret 6
}

Step 'Instalando Java'
Expand-Single (Get-Payload 'OpenJDK21*.zip') (Join-Path $InstallDir 'jre')
$jre = Join-Path $InstallDir 'jre'

Step 'Instalando WildFly'
Expand-Single (Get-Payload 'wildfly-*.zip') (Join-Path $InstallDir 'wildfly')
$wf = Join-Path $InstallDir 'wildfly'

$pgDir = Join-Path $InstallDir 'pgsql'
$pgData = Join-Path $InstallDir 'pgdata'
$psql = Join-Path $pgDir 'bin\psql.exe'
$isReady = Join-Path $pgDir 'bin\pg_isready.exe'

if ($reuse) {
    Step 'Reutilizando PostgreSQL y la base de datos existentes'
    if (-not (Get-Service -Name $pgService -ErrorAction SilentlyContinue)) {
        throw "No existe el servicio $pgService. Desinstala con la opción de borrar datos y vuelve a instalar."
    }
    Start-Service $pgService -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 30; $i++) {
        & $isReady -h localhost -p $PgPort | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 2
    }
} else {
    Step "Instalando PostgreSQL (puerto $PgPort, puede tardar varios minutos)"
    $pgArgs = @(
        '--mode', 'unattended', '--unattendedmodeui', 'none',
        '--superpassword', $pgSuper,
        '--servicename', $pgService,
        '--serverport', $PgPort,
        '--prefix', $pgDir,
        '--datadir', $pgData
    )
    $p = Start-Process -FilePath (Get-Payload 'postgresql-*-windows-x64.exe') -ArgumentList $pgArgs -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "El instalador de PostgreSQL termino con codigo $($p.ExitCode)" }

    for ($i = 0; $i -lt 30; $i++) {
        & $isReady -h localhost -p $PgPort | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 2
    }

    Step 'Creando usuario y base de datos'
    $env:PGPASSWORD = $pgSuper
    Invoke-Native $psql @('-h', 'localhost', '-p', $PgPort, '-U', 'postgres', '-c',
        "CREATE ROLE plantilla LOGIN PASSWORD '$dbPass';")
    Invoke-Native $psql @('-h', 'localhost', '-p', $PgPort, '-U', 'postgres', '-c',
        "CREATE DATABASE plantilla_local OWNER plantilla TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';")
    Remove-Item Env:\PGPASSWORD
}

Step 'Configurando driver y datasource en WildFly'
$mod = Join-Path $wf 'modules\org\postgresql\main'
New-Item -ItemType Directory -Force $mod | Out-Null
Copy-Item (Get-Payload 'postgresql-42*.jar') (Join-Path $mod 'postgresql.jar')
Copy-Item (Join-Path $jbossCfgDir 'postgresql-module.xml') (Join-Path $mod 'module.xml')

$env:JAVA_HOME = $jre
$env:NOPAUSE = 'true'
$env:PLANTILLA_DB_URL = "jdbc:postgresql://localhost:$PgPort/plantilla_local"
$env:PLANTILLA_DB_USER = 'plantilla'
$env:PLANTILLA_DB_PASSWORD = $dbPass
$env:PLANTILLA_KEYSTORE_PASSWORD = $ksPass
$cli = Join-Path $wf 'bin\jboss-cli.bat'
Invoke-Native $cli @("--file=$(Join-Path $jbossCfgDir 'datasource.cli')")

Step 'Generando autoridad certificadora y certificado HTTPS'
$ips = @(Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
    Select-Object -ExpandProperty IPAddress)
$certDir = Join-Path $InstallDir 'certs'
New-Item -ItemType Directory -Force $certDir | Out-Null
$hostnames = @('localhost', $env:COMPUTERNAME, "$($env:COMPUTERNAME).local")
$caArgs = @{}
if ($reuseCa) { $caArgs['ReuseCa'] = $true }
& (Join-Path $PSScriptRoot 'make-certs.ps1') -OutDir $certDir -Ips $ips -Hostnames $hostnames `
    -KeystorePassword $ksPass -Keytool (Join-Path $jre 'bin\keytool.exe') @caArgs

$cfgDir = Join-Path $wf 'standalone\configuration'
Copy-Item (Join-Path $certDir 'plantilla.p12') $cfgDir -Force
Copy-Item (Join-Path $certDir 'plantilla-ca.crt') $cfgDir -Force
$caCert = Import-Certificate -FilePath (Join-Path $cfgDir 'plantilla-ca.crt') -CertStoreLocation Cert:\LocalMachine\Root
Set-Content -Path (Join-Path $InstallDir 'ca-thumbprint.txt') -Value $caCert.Thumbprint -Encoding ascii
Remove-Item (Join-Path $certDir 'plantilla.p12'), (Join-Path $certDir 'plantilla-ca.crt') -Force
# ca.p12 (clave privada de la CA): solo SYSTEM y administradores.
Invoke-Native 'icacls.exe' @($certDir, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F')
Invoke-Native $cli @("--file=$(Join-Path $jbossCfgDir 'https.cli')")

# IPs con las que se hizo el certificado (la tarea programada las compara al arrancar).
Set-Content -Path (Join-Path $certDir 'ips.txt') -Value (($ips | Sort-Object) -join ',') -Encoding ascii
Register-RegenTask

Step 'Desplegando la aplicación'
Copy-Item (Get-Payload 'plantilla-api.war') (Join-Path $wf 'standalone\deployments\plantilla-api.war')

Step 'Abriendo puertos del firewall (redes privadas y de dominio)'
New-NetFirewallRule -DisplayName 'Plantilla Offline (HTTP/HTTPS)' -Direction Inbound -Protocol TCP `
    -LocalPort 8080, 8443 -Action Allow -Profile Private, Domain | Out-Null

Step 'Registrando el servicio de Windows'
$svcDir = Join-Path $InstallDir 'service'
New-Item -ItemType Directory -Force $svcDir | Out-Null
$svcExe = Join-Path $svcDir "$svcName.exe"
Copy-Item (Get-Payload 'WinSW-x64.exe') $svcExe

$xml = @"
<service>
  <id>$svcName</id>
  <name>Plantilla Offline - Servidor</name>
  <description>Servidor local de Plantilla Offline (WildFly).</description>
  <executable>$wf\bin\standalone.bat</executable>
  <arguments>-b 0.0.0.0 -Dplantilla.mode=LOCAL</arguments>
  <stopexecutable>$wf\bin\jboss-cli.bat</stopexecutable>
  <stoparguments>--connect --command=:shutdown</stoparguments>
  <workingdirectory>$wf</workingdirectory>
  <env name="JAVA_HOME" value="$jre"/>
  <env name="JBOSS_HOME" value="$wf"/>
  <env name="NOPAUSE" value="true"/>
  <env name="PLANTILLA_DB_URL" value="jdbc:postgresql://localhost:$PgPort/plantilla_local"/>
  <env name="PLANTILLA_DB_USER" value="plantilla"/>
  <env name="PLANTILLA_DB_PASSWORD" value="$dbPass"/>
  <env name="PLANTILLA_KEYSTORE_PASSWORD" value="$ksPass"/>
  <env name="PLANTILLA_SETUP_TOKEN" value="$setupToken"/>
  <depend>$pgService</depend>
  <startmode>Automatic</startmode>
  <onfailure action="restart" delay="10 sec"/>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>5</keepFiles>
  </log>
</service>
"@
$svcXml = Join-Path $svcDir "$svcName.xml"
[IO.File]::WriteAllText($svcXml, $xml, (New-Object System.Text.UTF8Encoding($false)))
# El XML contiene las claves: solo SYSTEM y administradores pueden leerlo.
Invoke-Native 'icacls.exe' @($svcXml, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F')

Invoke-Native $svcExe @('install')
Invoke-Native $svcExe @('start')

Step 'Esperando a que el servidor responda'
if (-not (Wait-Health)) { Write-Warning "El servidor no respondió a tiempo. Revisa $wf\standalone\log\server.log" }
$mainIp = Get-MainIp
$hostName = "$($env:COMPUTERNAME).local"
Write-Shortcut $hostName

$pgInfo = if ($reuse) { '(la de la instalación anterior, se conserva)' } else { $pgSuper }
$info = Join-Path $InstallDir 'install-info.txt'
@"
Plantilla Offline - datos de la instalación

Primer uso: abre la dirección de abajo y crea la cuenta de administrador
(la pantalla "Configuración inicial" aparece sola la primera vez).
Después, con sesión iniciada, puedes pulsar el icono de nube para
conectar este equipo con tu nube y descargar tus datos.

Código de configuración: $setupToken   (se pide al crear el administrador)
Dirección (nombre)    : https://$hostName`:8443/plantilla-api/
Dirección (respaldo)  : https://$mainIp`:8443/plantilla-api/
Contraseña postgres   : $pgInfo   (puerto $PgPort)

iPhone: abrir en Safari http://$hostName`:8080/plantilla-api/api/pki/ca
        instalar el perfil y activarlo en Ajustes > General > Información > Certificados de confianza
        y entrar por https://$hostName`:8443/plantilla-api/
"@ | Set-Content -Path $info -Encoding utf8
Invoke-Native 'icacls.exe' @($info, '/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F')

Write-Host "`nInstalación terminada. Datos en: $info" -ForegroundColor Green