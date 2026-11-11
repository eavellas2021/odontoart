# Quita la tarea de arranque automático de la API. No detiene ni desinstala MySQL.

Set-StrictMode -Version Latest
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $MyInvocation.MyCommand.Path
  )
  exit 0
}

Unregister-ScheduledTask -TaskName 'OdontoArt-API' -Confirm:$false -ErrorAction SilentlyContinue
Write-Host 'Se quitó la tarea OdontoArt-API.'
pause
