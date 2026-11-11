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
