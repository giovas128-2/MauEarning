param([switch]$Network)

$ErrorActionPreference = 'Stop'

$phpCommand = Get-Command php -ErrorAction Stop
$phpDirectory = Split-Path $phpCommand.Source
$extensionDirectory = Join-Path $phpDirectory 'ext'
$publicDirectory = Join-Path $PSScriptRoot 'public'
$listenAddress = if ($Network) { '0.0.0.0:8001' } else { 'localhost:8001' }

& $phpCommand.Source `
  -d "extension_dir=$extensionDirectory" `
  -d extension=openssl `
  -d extension=pdo_sqlite `
  -S $listenAddress `
  -t $publicDirectory
