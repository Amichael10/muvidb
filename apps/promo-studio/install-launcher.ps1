$cmdPath = Join-Path $PSScriptRoot "start-studio.cmd"
$baseKey = "HKCU:\Software\Classes\muvidb-promo"
New-Item -Path $baseKey -Force | Out-Null
Set-ItemProperty -Path $baseKey -Name "(Default)" -Value "URL:MuviDB Promo Studio Protocol"
Set-ItemProperty -Path $baseKey -Name "URL Protocol" -Value ""
$cmdKey = "$baseKey\shell\open\command"
New-Item -Path $cmdKey -Force | Out-Null
Set-ItemProperty -Path $cmdKey -Name "(Default)" -Value "`"$cmdPath`""
Write-Output "Registered muvidb-promo:// protocol -> $cmdPath"
