$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$package = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
$policy = Get-Content -LiteralPath (Join-Path $projectRoot 'dist/release-policy.json') -Raw | ConvertFrom-Json
if ($policy.official -ne $true -or $policy.mode -eq 'maintenance') {throw 'Maintenance builds must not be published to the official Pages project'}
$outputRoot = Join-Path $projectRoot 'releases'
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
# vite build cleans dist/, so copy the Functions entry in after every build.
# Same-origin profile API relay: Pages Functions must ship with the static
# bundle, or the site's /api path never reaches the host backend.
$functionsSource = Join-Path $projectRoot 'functions'
$functionsTarget = Join-Path (Join-Path $projectRoot 'dist') 'functions'
if (Test-Path -LiteralPath $functionsTarget) {Remove-Item -LiteralPath $functionsTarget -Recurse -Force}
Copy-Item -LiteralPath $functionsSource -Destination $functionsTarget -Recurse
$items = @('index.html','recovery.html','contract.json','deployment.conflux.json','assets','functions') | ForEach-Object {Join-Path (Join-Path $projectRoot 'dist') $_}
foreach ($item in $items) {if (!(Test-Path -LiteralPath $item)) {throw "Missing build asset: $item"}}
$zipPath = Join-Path $outputRoot ('chainvote-pages-v' + $package.version + '.zip')
Compress-Archive -LiteralPath $items -DestinationPath $zipPath -CompressionLevel Optimal -Force
$hasher = [Security.Cryptography.SHA256]::Create()
try {$hash = [BitConverter]::ToString($hasher.ComputeHash([IO.File]::ReadAllBytes($zipPath))).Replace('-','')} finally {$hasher.Dispose()}
[pscustomobject]@{Path=$zipPath;Hash=$hash} | ConvertTo-Json
