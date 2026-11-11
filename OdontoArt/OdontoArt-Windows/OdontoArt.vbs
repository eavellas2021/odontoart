Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
exe = folder & "\odonto_art.exe"
Set sh = CreateObject("Wscript.Shell")
sh.CurrentDirectory = folder
sh.Run """" & exe & """", 1, False
