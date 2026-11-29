# Run only on the trusted event LAN, after first starting the application.
$ErrorActionPreference='Stop'
$folder=$PSScriptRoot
$isAdmin=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if(-not $isAdmin){Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "'+$PSCommandPath+'"');exit}
$config=Get-Content -LiteralPath (Join-Path $folder 'Data/config.json') -Raw | ConvertFrom-Json
$binary=Join-Path $folder 'runtime/node.exe'
$ruleName='QiArena-'+$config.instance
$existing=Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
if($existing){Remove-NetFirewallRule -Name $ruleName}
New-NetFirewallRule -Name $ruleName -DisplayName 'QiArena event referees (local subnet only)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ([int]$config.appPort) -Program $binary -RemoteAddress LocalSubnet -Profile Any | Out-Null
Add-Type -AssemblyName PresentationFramework
[System.Windows.MessageBox]::Show('已允许同一局域网设备访问本程序的赛事端口。数据库端口未开放。请使用可信的现场网络。','弈境赛事') | Out-Null
