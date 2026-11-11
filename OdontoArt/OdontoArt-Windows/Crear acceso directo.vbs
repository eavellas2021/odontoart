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
