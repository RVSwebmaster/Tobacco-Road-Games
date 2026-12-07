function Invoke-WithTemporaryWranglerConfig {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)][string]$ConfigPath,
    [Parameter(Mandatory = $true)][scriptblock]$Download,
    [Parameter(Mandatory = $true)][scriptblock]$Operation
  )

  if (Test-Path -LiteralPath $ConfigPath) {
    throw "Unexpected Wrangler config already exists in the release workspace."
  }

  $downloadStarted = $false
  $ownedCreationTimeUtc = $null
  try {
    $downloadStarted = $true
    try {
      $downloadResult = & $Download
    } finally {
      if (Test-Path -LiteralPath $ConfigPath) {
        $ownedCreationTimeUtc = (Get-Item -LiteralPath $ConfigPath).CreationTimeUtc
      }
    }
    & $Operation $downloadResult
  } finally {
    if ($downloadStarted -and $null -ne $ownedCreationTimeUtc -and (Test-Path -LiteralPath $ConfigPath)) {
      $currentCreationTimeUtc = (Get-Item -LiteralPath $ConfigPath).CreationTimeUtc
      if ($currentCreationTimeUtc -ne $ownedCreationTimeUtc) {
        throw "Temporary Wrangler config changed outside this release operation; leaving it in place."
      }
      Remove-Item -LiteralPath $ConfigPath -Force
    }
  }
}

function Resolve-ReleaseWranglerCli {
  param([Parameter(Mandatory = $true)][string]$SourceRoot)

  $cli = Join-Path $SourceRoot "node_modules\wrangler\bin\wrangler.js"
  $lockPath = Join-Path $SourceRoot "package-lock.json"
  $packagePath = Join-Path $SourceRoot "node_modules\wrangler\package.json"
  foreach ($path in @($cli, $lockPath, $packagePath)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      throw "Release artifact is missing its pinned Wrangler installation: $path"
    }
  }

  $lock = Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json -AsHashtable
  $package = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json
  $expectedVersion = [string]$lock["packages"]["node_modules/wrangler"]["version"]
  $installedVersion = [string]$package.version
  if (-not $expectedVersion -or $installedVersion -ne $expectedVersion) {
    throw "Release artifact Wrangler version does not match package-lock.json."
  }
  return $cli
}
