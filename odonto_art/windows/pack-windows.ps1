Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $root "pubspec.yaml"))) {
  $root = "C:\OdontoArt\odonto_art"
}

$out = "C:\OdontoArt\OdontoArt-Windows"
$exeDir = Join-Path $root "build\windows\x64\runner\Release"
$nodeVersion = "22.18.0"
$nodeZipName = "node-v$nodeVersion-win-x64.zip"
$nodeUrl = "https://nodejs.org/dist/v$nodeVersion/$nodeZipName"
$work = Join-Path $env:TEMP "odontoart-pack"

Write-Host "Empaquetando OdontoArt en $out"

if (-not (Test-Path (Join-Path $exeDir "odonto_art.exe"))) {
  throw "No existe odonto_art.exe. Compile primero con flutter build windows --release"
}

if (Test-Path $out) {
  Remove-Item $out -Recurse -Force
}
New-Item -ItemType Directory -Path $out | Out-Null

Copy-Item -Path (Join-Path $exeDir "*") -Destination $out -Recurse -Force

# Servidor y frontend ya compilado
New-Item -ItemType Directory -Path (Join-Path $out "server") -Force | Out-Null
robocopy (Join-Path $root "server") (Join-Path $out "server") /E /NFL /NDL /NJH /NJS /nc /ns /np `
  /XD node_modules\.cache /XF .env | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy server falló: $LASTEXITCODE" }

New-Item -ItemType Directory -Path (Join-Path $out "client\dist") -Force | Out-Null
robocopy (Join-Path $root "client\dist") (Join-Path $out "client\dist") /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy client falló: $LASTEXITCODE" }

Copy-Item (Join-Path $root "server\.env.example") (Join-Path $out "server\.env") -Force

# Node portable
New-Item -ItemType Directory -Path $work -Force | Out-Null
$zip = Join-Path $work $nodeZipName
if (-not (Test-Path $zip)) {
  Write-Host "Descargando Node.js $nodeVersion portable..."
  Invoke-WebRequest -Uri $nodeUrl -OutFile $zip
}
$extract = Join-Path $work "node"
if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
Expand-Archive -Path $zip -DestinationPath $extract -Force
$inner = Join-Path $extract "node-v$nodeVersion-win-x64"
$nodeDest = Join-Path $out "runtime\node"
New-Item -ItemType Directory -Path $nodeDest -Force | Out-Null
Copy-Item -Path (Join-Path $inner "*") -Destination $nodeDest -Recurse -Force

# Acceso directo / lanzador
$vbs = @"
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
exe = folder & "\odonto_art.exe"
Set sh = CreateObject("Wscript.Shell")
sh.CurrentDirectory = folder
sh.Run """" & exe & """", 1, False
"@
Set-Content -Path (Join-Path $out "OdontoArt.vbs") -Value $vbs -Encoding ASCII

$shortcutVbs = @"
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
desktop = CreateObject("WScript.Shell").SpecialFolders("Desktop")
Set sh = CreateObject("WScript.Shell")
Set sc = sh.CreateShortcut(desktop & "\OdontoArt.lnk")
sc.TargetPath = folder & "\odonto_art.exe"
sc.WorkingDirectory = folder
sc.WindowStyle = 1
sc.Description = "OdontoArt"
sc.Save
MsgBox "Se creo el acceso directo OdontoArt en el Escritorio.", 64, "OdontoArt"
"@
Set-Content -Path (Join-Path $out "Crear acceso directo.vbs") -Value $shortcutVbs -Encoding ASCII

$showUrlVbs = @"
On Error Resume Next
msg = ""
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
Set addrs = wmi.ExecQuery("SELECT * FROM Win32_NetworkAdapterConfiguration WHERE IPEnabled=True")
For Each a In addrs
  If Not IsNull(a.IPAddress) Then
    ips = a.IPAddress
    For Each ip In ips
      If InStr(ip, ":") = 0 And ip <> "127.0.0.1" Then
        msg = msg & "http://" & ip & ":3001" & vbCrLf
      End If
    Next
  End If
Next
If msg = "" Then
  msg = "No se encontro una IP de red. Revise que este PC este conectado a la red local."
Else
  msg = "En los otros equipos abra Edge o Chrome y entre a:" & vbCrLf & vbCrLf & msg & vbCrLf & "Deje OdontoArt abierto en este computador."
End If
MsgBox msg, 64, "OdontoArt"
"@
Set-Content -Path (Join-Path $out "Ver direccion de red.vbs") -Value $showUrlVbs -Encoding ASCII

$firewallVbs = @"
If WScript.Arguments.Count = 0 Then
  CreateObject("Shell.Application").ShellExecute "wscript.exe", """" & WScript.ScriptFullName & """ elevated", "", "runas", 1
  WScript.Quit
End If
Set sh = CreateObject("Wscript.Shell")
sh.Run "netsh advfirewall firewall delete rule name=OdontoArt", 0, True
sh.Run "netsh advfirewall firewall add rule name=OdontoArt dir=in action=allow protocol=TCP localport=3001 profile=private,domain", 0, True
MsgBox "Listo. Los otros equipos de la red ya pueden entrar por el navegador.", 64, "OdontoArt"
"@
Set-Content -Path (Join-Path $out "Permitir acceso desde la red.vbs") -Value $firewallVbs -Encoding ASCII

$readme = @"
OdontoArt para Windows
======================

Instalacion (una sola vez, sin terminal):
1. Copie esta carpeta completa a C:\OdontoArt-Windows (o Program Files).
2. Instale MySQL 8 con el instalador grafico:
   https://dev.mysql.com/downloads/installer/
   - Tipo: Server only o Developer Default
   - Defina contrasena de root (recuerdela)
   - Deje el servicio MySQL para que inicie con Windows
3. Si Windows lo pide, instale WebView2 Runtime:
   https://developer.microsoft.com/microsoft-edge/webview2/
4. Haga doble clic en "Crear acceso directo.vbs" (opcional).
5. Abra OdontoArt.exe o el icono del Escritorio.
6. Para otros PCs de la red: doble clic en "Permitir acceso desde la red.vbs"
   (acepte el aviso de Windows). Luego "Ver direccion de red.vbs".

Uso diario:
- Encienda el PC servidor (MySQL arranca solo) y deje OdontoArt abierto.
- Si pide contrasena de MySQL, escriba la de root y pulse Guardar.

Otros equipos (navegador):
- Misma red WiFi/cable que el PC servidor.
- Abra Edge o Chrome y entre a http://IP-DEL-SERVIDOR:3001
- La IP aparece con "Ver direccion de red.vbs" en el PC servidor.
- No instale OdontoArt en esos equipos.

Usuarios iniciales:
- admin / admin123
- odontologo / odonto123
"@
Set-Content -Path (Join-Path $out "LEEME.txt") -Value $readme -Encoding UTF8

Write-Host "Listo: $out"
Get-ChildItem $out | Select-Object Name, Length
