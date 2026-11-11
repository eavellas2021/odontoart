# Arranca MySQL (si está detenido) y la API Node de OdontoArt en el puerto 3001.
# Pensado para Task Scheduler (inicio de Windows) y para ejecución manual.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent (Split-Path -Parent $scriptDir)
if (-not (Test-Path (Join-Path $root 'server\src\index.js'))) {
  $root = 'C:\OdontoArt\odonto_art'
}

$logDir = Join-Path $env:ProgramData 'OdontoArt'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$logFile = Join-Path $logDir 'startup.log'

function Write-Log([string]$msg) {
  $line = '{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $msg
  Add-Content -Path $logFile -Value $line -Encoding UTF8
}

function Test-PortOpen([int]$port) {
  try {
    $c = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1
    return [bool]$c
  } catch {
    $net = netstat -ano | Select-String (":$port\s+") | Select-String 'LISTENING'
    return [bool]$net
  }
}

function Test-ApiHealth {
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -UseBasicParsing -TimeoutSec 3
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

function Get-NodeExe {
  $candidates = @(
    (Join-Path $root 'runtime\node\node.exe'),
    'C:\OdontoArt\OdontoArt-Windows\runtime\node\node.exe',
    (Join-Path ${env:ProgramFiles} 'nodejs\node.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')
  )
  foreach ($p in $candidates) {
    if ($p -and (Test-Path $p)) { return $p }
  }
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

Write-Log "Inicio arranque (root=$root)"

$mysqlSvcs = Get-Service -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -match 'mysql|mariadb' }
if (-not $mysqlSvcs) {
  Write-Log 'AVISO: no hay servicio Windows de MySQL/MariaDB.'
} else {
  foreach ($svc in $mysqlSvcs) {
    if ($svc.StartType -eq 'Disabled') {
      Write-Log "AVISO: $($svc.Name) está deshabilitado; no se inicia."
      continue
    }
    if ($svc.Status -ne 'Running') {
      Write-Log "Iniciando servicio $($svc.Name)..."
      try {
        Start-Service -Name $svc.Name -ErrorAction Stop
        Write-Log "Servicio $($svc.Name) en marcha."
      } catch {
        Write-Log "ERROR al iniciar $($svc.Name): $($_.Exception.Message)"
      }
    } else {
      Write-Log "Servicio $($svc.Name) ya estaba en marcha."
    }
  }
}

$waitMysql = 60
while ($waitMysql -gt 0 -and -not (Test-PortOpen 3306)) {
  Start-Sleep -Seconds 2
  $waitMysql -= 2
}
if (Test-PortOpen 3306) {
  Write-Log 'MySQL escuchando en 3306.'
} else {
  Write-Log 'AVISO: no se detectó puerto 3306. Se intentará arrancar Node de todos modos.'
}

if (Test-ApiHealth) {
  Write-Log 'API ya responde en http://localhost:3001 — no se lanza otro proceso.'
  exit 0
}

$node = Get-NodeExe
if (-not $node) {
  Write-Log 'ERROR: no se encontró node.exe.'
  exit 1
}

$serverDir = Join-Path $root 'server'
$indexJs = Join-Path $serverDir 'src\index.js'
if (-not (Test-Path $indexJs)) {
  Write-Log "ERROR: no existe $indexJs"
  exit 1
}

$dist = Join-Path $root 'client\dist\index.html'
if (-not (Test-Path $dist)) {
  Write-Log "AVISO: falta client\\dist (la API puede arrancar, la UI web no). Compile con npm run build --prefix client."
}

$outLog = Join-Path $logDir 'api.out.log'
$errLog = Join-Path $logDir 'api.err.log'

Write-Log "Lanzando Node: $node $indexJs"
$p = Start-Process -FilePath $node -ArgumentList $indexJs -WorkingDirectory $serverDir `
  -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru

$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if (Test-ApiHealth) { $ok = $true; break }
  if ($p.HasExited) {
    Write-Log "ERROR: Node salió con código $($p.ExitCode). Revise $errLog"
    exit 1
  }
}

if ($ok) {
  Write-Log "API lista en http://localhost:3001 (PID $($p.Id))"
  exit 0
}

Write-Log "ERROR: Node arrancó pero /api/health no respondió a tiempo. Revise $errLog"
exit 1
