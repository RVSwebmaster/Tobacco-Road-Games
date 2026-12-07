$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "..\ops\release\wrangler-config-lifecycle.ps1")

$testRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("trg-release-config-" + [guid]::NewGuid().ToString("N"))
$sourceRoot = Join-Path $testRoot "source"
$configPath = Join-Path $sourceRoot "wrangler.toml"
$artifactPath = Join-Path $sourceRoot "app\index.html"
$manifestPath = Join-Path $testRoot "manifest.json"
New-Item -ItemType Directory -Path (Split-Path -Parent $artifactPath) -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $sourceRoot "node_modules\wrangler\bin") -Force | Out-Null
[System.IO.File]::WriteAllText($artifactPath, "immutable app artifact")
[System.IO.File]::WriteAllText($manifestPath, "immutable release manifest")
[System.IO.File]::WriteAllText((Join-Path $sourceRoot "package-lock.json"), '{"packages":{"":{"name":"trg-fixture"},"node_modules/wrangler":{"version":"4.171.1"}}}')
[System.IO.File]::WriteAllText((Join-Path $sourceRoot "node_modules\wrangler\package.json"), '{"version":"4.171.1"}')
[System.IO.File]::WriteAllText((Join-Path $sourceRoot "node_modules\wrangler\bin\wrangler.js"), "pinned release Wrangler")
$staleCli = Join-Path $testRoot "node_modules\wrangler\bin\wrangler.js"
New-Item -ItemType Directory -Path (Split-Path -Parent $staleCli) -Force | Out-Null
[System.IO.File]::WriteAllText($staleCli, "stale workspace Wrangler")

function Get-Hash([string]$Path) {
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Assert([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}

$artifactHash = Get-Hash $artifactPath
$manifestHash = Get-Hash $manifestPath

try {
  $deployScript = Get-Content -LiteralPath (Join-Path $PSScriptRoot "..\ops\release\deploy.ps1") -Raw
  Assert ($deployScript -match 'Invoke-WranglerCaptured\s+-Arguments\s+@\("pages", "download", "config"') "Wrangler config download bypassed the artifact-pinned CLI wrapper."
  Assert ($deployScript -notmatch '(?im)^\s*\$downloadOutput\s*=\s*&\s*npx\s+wrangler') "Wrangler config download still resolves through ambient npx."

  $resolvedCli = Resolve-ReleaseWranglerCli -SourceRoot $sourceRoot
  Assert ($resolvedCli -eq (Join-Path $sourceRoot "node_modules\wrangler\bin\wrangler.js")) "Release wrapper did not resolve Wrangler from the immutable artifact source."
  Assert ($resolvedCli -ne $staleCli) "Release wrapper selected a stale workspace-level Wrangler installation."

  [System.IO.File]::WriteAllText((Join-Path $sourceRoot "node_modules\wrangler\package.json"), '{"version":"4.171.0"}')
  $versionMismatchRefused = $false
  try { Resolve-ReleaseWranglerCli -SourceRoot $sourceRoot | Out-Null }
  catch { $versionMismatchRefused = $_.Exception.Message -eq "Release artifact Wrangler version does not match package-lock.json." }
  Assert $versionMismatchRefused "Release wrapper accepted a Wrangler version that differs from its lockfile."
  [System.IO.File]::WriteAllText((Join-Path $sourceRoot "node_modules\wrangler\package.json"), '{"version":"4.171.1"}')

  $result = Invoke-WithTemporaryWranglerConfig -ConfigPath $configPath -Download {
    [System.IO.File]::WriteAllText($configPath, 'name = "test-preview"')
    [pscustomobject]@{ ExitCode = 0 }
  } -Operation {
    param($downloadResult)
    Assert ($downloadResult.ExitCode -eq 0) "Preview download result was not passed to the operation."
    Assert (Test-Path -LiteralPath $configPath) "Preview operation did not receive its generated config."
    Assert ((Get-Content -LiteralPath $configPath -Raw) -eq 'name = "test-preview"') "Preview config contents changed unexpectedly."
    [System.IO.File]::AppendAllText($configPath, "`n# normalized by release wrapper")
    "preview-complete"
  }
  Assert ($result -eq "preview-complete") "Preview operation result was not returned."
  Assert (-not (Test-Path -LiteralPath $configPath)) "Clean release workspace retained wrangler.toml after Preview."

  $operationFailed = $false
  try {
    Invoke-WithTemporaryWranglerConfig -ConfigPath $configPath -Download {
      [System.IO.File]::WriteAllText($configPath, 'name = "test-staging"')
      [pscustomobject]@{ ExitCode = 0 }
    } -Operation {
      [System.IO.File]::AppendAllText($configPath, "`n# normalized before failure")
      throw "simulated release operation failure"
    }
  } catch {
    $operationFailed = $_.Exception.Message -eq "simulated release operation failure"
  }
  Assert $operationFailed "Simulated operation failure was not propagated."
  Assert (-not (Test-Path -LiteralPath $configPath)) "Generated config survived an operation failure."

  $nonzeroDownloadFailed = $false
  try {
    Invoke-WithTemporaryWranglerConfig -ConfigPath $configPath -Download {
      [System.IO.File]::WriteAllText($configPath, 'name = "failed-preview-download"')
      [pscustomobject]@{ ExitCode = 1 }
    } -Operation {
      param($downloadResult)
      if ($downloadResult.ExitCode -ne 0) { throw "Could not download target Pages configuration." }
    }
  } catch {
    $nonzeroDownloadFailed = $_.Exception.Message -eq "Could not download target Pages configuration."
  }
  Assert $nonzeroDownloadFailed "Nonzero config download result was not handled as a release failure."
  Assert (-not (Test-Path -LiteralPath $configPath)) "Generated config survived a nonzero download result."

  $downloadFailed = $false
  try {
    Invoke-WithTemporaryWranglerConfig -ConfigPath $configPath -Download {
      [System.IO.File]::WriteAllText($configPath, 'name = "partial-download"')
      throw "simulated download failure"
    } -Operation { throw "Operation should not run after a failed download." }
  } catch {
    $downloadFailed = $_.Exception.Message -eq "simulated download failure"
  }
  Assert $downloadFailed "Simulated download failure was not propagated."
  Assert (-not (Test-Path -LiteralPath $configPath)) "Partial generated config survived a download failure."

  [System.IO.File]::WriteAllText($configPath, "owner data - do not delete")
  $downloadCalled = $false
  $operationCalled = $false
  $preexistingRefused = $false
  try {
    Invoke-WithTemporaryWranglerConfig -ConfigPath $configPath -Download {
      $downloadCalled = $true
    } -Operation {
      $operationCalled = $true
    }
  } catch {
    $preexistingRefused = $_.Exception.Message -eq "Unexpected Wrangler config already exists in the release workspace."
  }
  Assert $preexistingRefused "Unexpected pre-existing Wrangler config was not refused."
  Assert (-not $downloadCalled -and -not $operationCalled) "Pre-existing config refusal ran the download or operation."
  Assert ((Get-Content -LiteralPath $configPath -Raw) -eq "owner data - do not delete") "Pre-existing config was altered."
  Remove-Item -LiteralPath $configPath -Force

  Assert ((Get-Hash $artifactPath) -eq $artifactHash) "Immutable application artifact changed during config lifecycle operations."
  Assert ((Get-Hash $manifestPath) -eq $manifestHash) "Release manifest changed during config lifecycle operations."
  Write-Output "Release wrapper Wrangler config lifecycle tests passed."
} finally {
  Remove-Item -LiteralPath $testRoot -Recurse -Force -ErrorAction SilentlyContinue
}
