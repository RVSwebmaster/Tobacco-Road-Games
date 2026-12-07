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
