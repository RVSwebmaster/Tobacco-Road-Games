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
