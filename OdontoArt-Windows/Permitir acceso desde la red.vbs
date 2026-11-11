If WScript.Arguments.Count = 0 Then
  CreateObject("Shell.Application").ShellExecute "wscript.exe", """" & WScript.ScriptFullName & """ elevated", "", "runas", 1
  WScript.Quit
End If
Set sh = CreateObject("Wscript.Shell")
sh.Run "netsh advfirewall firewall delete rule name=OdontoArt", 0, True
sh.Run "netsh advfirewall firewall add rule name=OdontoArt dir=in action=allow protocol=TCP localport=3001 profile=private,domain", 0, True
MsgBox "Listo. Los otros equipos de la red ya pueden entrar por el navegador.", 64, "OdontoArt"
