# Configura MySQL para arrancar con Windows y registra la tarea que levanta la API OdontoArt.
# Ejecutar una vez como Administrador.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $self = $MyInvocation.MyCommand.Path
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $self
  )
  exit 0
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$startScript = Join-Path $scriptDir 'Start-OdontoArtServices.ps1'
if (-not (Test-Path $startScript)) {
  throw "No se encontró $startScript"
}

$mysqlSvcs = Get-Service -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match 'mysql|mariadb' }
if (-not $mysqlSvcs) {
  Write-Host 'No se encontró el servicio MySQL/MariaDB. Instálelo y vuelva a ejecutar este script.' -ForegroundColor Yellow
} else {
  foreach ($svc in $mysqlSvcs) {
    Write-Host "MySQL: $($svc.Name) ($($svc.Status))"
    sc.exe config $svc.Name start= delayed-auto | Out-Null
    if ($svc.Status -ne 'Running') {
      Start-Service -Name $svc.Name
    }
  }
}

$taskName = 'OdontoArt-API'
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

$action = New-ScheduledTaskAction `
  -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""

$triggerStartup = New-ScheduledTaskTrigger -AtStartup
$triggerStartup.Delay = 'PT45S'
$triggerLogon = New-ScheduledTaskTrigger -AtLogOn

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -StartWhenAvailable `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

$registered = $false
try {
  $runAs = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  Register-ScheduledTask -TaskName $taskName -Action $action `
    -Trigger @($triggerStartup, $triggerLogon) `
    -Settings $settings -Principal $runAs -Force | Out-Null
  $registered = $true
  Write-Host 'Tarea OdontoArt-API: arranque de Windows (SYSTEM) e inicio de sesión.'
} catch {
  Write-Host 'Sin privilegios de SYSTEM; se registra al iniciar sesión de este usuario.'
}

if (-not $registered) {
  $triggerUser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  Register-ScheduledTask -TaskName $taskName -Action $action `
    -Trigger $triggerUser -Settings $settings -Force | Out-Null
}

$startup = [Environment]::GetFolderPath('Startup')
$vbsPath = Join-Path $startup 'OdontoArt-API.vbs'
$vbs = @"
Set sh = CreateObject("Wscript.Shell")
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""$startScript""", 0, False
"@
Set-Content -Path $vbsPath -Value $vbs -Encoding ASCII
Write-Host "Acceso de inicio de Windows: $vbsPath"

try {
  netsh advfirewall firewall delete rule name=OdontoArt | Out-Null
  netsh advfirewall firewall add rule name=OdontoArt dir=in action=allow protocol=TCP localport=3001 profile=private,domain | Out-Null
  Write-Host 'Firewall: puerto 3001 permitido en red privada.'
} catch {
  Write-Host 'No se pudo crear la regla de firewall (hace falta Administrador).'
}

Write-Host 'Arrancando servicios ahora...'
& $startScript
$code = $LASTEXITCODE
if ($code -eq 0) {
  Write-Host 'Listo. Al encender el PC e iniciar sesión, MySQL y http://localhost:3001 deben quedar activos.' -ForegroundColor Green
} else {
  Write-Host "Arranque inmediato terminó con código $code. Revise C:\ProgramData\OdontoArt\startup.log" -ForegroundColor Yellow
}
if ($Host.Name -eq 'ConsoleHost') { pause }
