function Get-VerifiedRollbackMarker {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)][string]$MarkerUrl,
    [Parameter(Mandatory = $true)][string]$ExpectedCommitSha,
    [Parameter(Mandatory = $true)][string]$DeploymentSource,
    [Parameter(Mandatory = $true)][scriptblock]$Fetch
  )

  if ($ExpectedCommitSha -notmatch '^[a-f0-9]{40}$') {
    throw "Rollback evidence requires the full expected Production commit SHA."
  }
  if ($DeploymentSource -notmatch '^[a-f0-9]{7,40}$') {
    throw "Cloudflare deployment metadata does not contain a usable source SHA."
  }

  try {
    $response = & $Fetch $MarkerUrl
  } catch {
    throw "Could not fetch the rollback marker from the configured Production origin."
  }
  if ($null -eq $response -or [int]$response.StatusCode -ne 200 -or [string]$response.ContentType -notmatch '(?i)^application/json(?:\s*;|$)') {
    throw "The configured Production origin did not return an HTTP 200 JSON rollback marker."
  }

  try {
    $marker = [string]$response.Content | ConvertFrom-Json -ErrorAction Stop
  } catch {
    throw "The configured Production origin returned an invalid rollback marker."
  }

  if ([string]$marker.commitSha -notmatch '^[a-f0-9]{40}$' -or
      -not [string]::Equals([string]$marker.commitSha, $ExpectedCommitSha, [System.StringComparison]::OrdinalIgnoreCase) -or
      -not ([string]$marker.commitSha).StartsWith($DeploymentSource, [System.StringComparison]::OrdinalIgnoreCase) -or
      [string]$marker.sourceOutputSha256 -notmatch '^[a-f0-9]{64}$') {
    throw "The Production release marker does not match the expected full source SHA and Cloudflare deployment source."
  }

  return $marker
}

function Test-CompletedProductionRelease {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory = $true)][string]$ReleaseId,
    [Parameter(Mandatory = $true)][string]$CommitSha,
    [Parameter(Mandatory = $true)][string]$ManifestSha256,
    [Parameter(Mandatory = $true)][string]$SourceOutputSha256,
    [Parameter(Mandatory = $true)]$ReleaseRecord,
    [Parameter(Mandatory = $true)]$LiveMarker,
    [Parameter(Mandatory = $true)][object[]]$Deployments
  )

  if ($CommitSha -notmatch '^[a-f0-9]{40}$' -or
      $ManifestSha256 -notmatch '^[a-f0-9]{64}$' -or
      $SourceOutputSha256 -notmatch '^[a-f0-9]{64}$') {
    return $false
  }

  $production = $ReleaseRecord.production
  $verification = $production.verification
  if ($ReleaseRecord.releaseId -ne $ReleaseId -or
      $ReleaseRecord.releaseSha -ne $CommitSha -or
      $ReleaseRecord.manifestSha256 -ne $ManifestSha256 -or
      $ReleaseRecord.releaseManifest.commitSha -ne $CommitSha -or
      $ReleaseRecord.releaseManifest.manifestSha256 -ne $ManifestSha256 -or
      $production.target -ne 'production' -or
      $production.deploymentEnvironment -ne 'Production' -or
      $production.branch -ne 'main' -or
      $production.commitSha -ne $CommitSha -or
      $production.manifestSha256 -ne $ManifestSha256 -or
      $production.sourceOutputSha256 -ne $SourceOutputSha256 -or
      -not $production.deploymentId -or
      -not $production.deploymentUrl -or
      $verification.passed -ne $true -or
      $verification.commitSha -ne $CommitSha -or
      $verification.manifestSha256 -ne $ManifestSha256) {
    return $false
  }

  if ($LiveMarker.releaseId -ne $ReleaseId -or
      $LiveMarker.commitSha -ne $CommitSha -or
      $LiveMarker.sourceOutputSha256 -ne $SourceOutputSha256) {
    return $false
  }

  $matchingDeployment = @($Deployments | Where-Object {
    $_.Id -eq $production.deploymentId -and
    $_.Environment -eq 'Production' -and
    $_.Branch -eq 'main' -and
    ([string]$_.Source).StartsWith($CommitSha.Substring(0, 7), [System.StringComparison]::OrdinalIgnoreCase) -and
    $_.Deployment -eq $production.deploymentUrl -and
    [string]$_.Status -notmatch '(?i)(failure|failed|cancel|skip|build|deploy|queue|progress)'
  })
  return $matchingDeployment.Count -eq 1
}
