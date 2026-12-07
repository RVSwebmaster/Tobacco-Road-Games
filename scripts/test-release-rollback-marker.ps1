$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "..\ops\release\rollback-marker.ps1")

function Assert([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw $Message }
}

$expectedSha = "b515f2a01155a24a505a371ce18a8c18da5a735d"
$marker = [ordered]@{
  commitSha = $expectedSha
  releaseId = "previous-production-release"
  sourceOutputSha256 = "a" * 64
}
$jsonResponse = [pscustomobject]@{
  StatusCode = 200
  ContentType = "application/json"
  Content = $marker | ConvertTo-Json -Compress
}
$returned = Get-VerifiedRollbackMarker -MarkerUrl "https://store.example/trg-release.json" -ExpectedCommitSha $expectedSha -DeploymentSource "b515f2a" -Fetch { param($uri) $jsonResponse }
Assert ($returned.commitSha -eq $expectedSha) "Valid full-SHA rollback marker was not accepted."

$accessRedirectRefused = $false
try {
  Get-VerifiedRollbackMarker -MarkerUrl "https://deployment.pages.dev/trg-release.json" -ExpectedCommitSha $expectedSha -DeploymentSource "b515f2a" -Fetch {
    param($uri)
    [pscustomobject]@{ StatusCode = 302; ContentType = "text/html"; Content = "<html>Cloudflare Access login</html>" }
  }
} catch {
  $accessRedirectRefused = $_.Exception.Message -eq "The configured Production origin did not return an HTTP 200 JSON rollback marker."
}
Assert $accessRedirectRefused "Access redirect HTML was not safely rejected as a rollback marker."

$sourceMismatchRefused = $false
try {
  Get-VerifiedRollbackMarker -MarkerUrl "https://store.example/trg-release.json" -ExpectedCommitSha ("0" * 40) -DeploymentSource "b515f2a" -Fetch { param($uri) $jsonResponse }
} catch {
  $sourceMismatchRefused = $_.Exception.Message -eq "The Production release marker does not match the expected full source SHA and Cloudflare deployment source."
}
Assert $sourceMismatchRefused "A mismatched rollback commit SHA was not refused."

$invalidSourceRefused = $false
try {
  Get-VerifiedRollbackMarker -MarkerUrl "https://store.example/trg-release.json" -ExpectedCommitSha $expectedSha -DeploymentSource "deadbee" -Fetch { param($uri) $jsonResponse }
} catch {
  $invalidSourceRefused = $_.Exception.Message -eq "The Production release marker does not match the expected full source SHA and Cloudflare deployment source."
}
Assert $invalidSourceRefused "A release marker that disagreed with Cloudflare's deployment source was not refused."

Write-Output "Release rollback marker tests passed."
