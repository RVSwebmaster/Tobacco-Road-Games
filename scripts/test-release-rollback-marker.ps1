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

# Reproducing a retry after the exact candidate has already gone live: the pinned
# original baseline remains b515..., but both live deployment metadata and its
# public marker now identify the approved eedf... candidate. The retry path may
# no-op only when the complete prior release record, live marker, and deployment
# record all agree; first-time rollback validation above remains strict.
$candidateSha = "eedf9ea1bc3be47815f6115b7dd71d7c99181ea3"
$candidateManifestSha = "f" * 64
$candidateOutputSha = "a" * 64
$releaseId = "404-home-regression"
$completedRecord = [pscustomobject]@{
  releaseId = $releaseId
  releaseSha = $candidateSha
  manifestSha256 = $candidateManifestSha
  releaseManifest = [pscustomobject]@{ commitSha = $candidateSha; manifestSha256 = $candidateManifestSha }
  production = [pscustomobject]@{
    target = "production"
    deploymentEnvironment = "Production"
    branch = "main"
    commitSha = $candidateSha
    manifestSha256 = $candidateManifestSha
    sourceOutputSha256 = $candidateOutputSha
    deploymentId = "candidate-deployment"
    deploymentUrl = "https://candidate-deployment.pages.dev"
    verification = [pscustomobject]@{
      passed = $true
      commitSha = $candidateSha
      manifestSha256 = $candidateManifestSha
    }
  }
}
$candidateMarker = [pscustomobject]@{
  releaseId = $releaseId
  commitSha = $candidateSha
  sourceOutputSha256 = $candidateOutputSha
}
$candidateDeployment = [pscustomobject]@{
  Id = "candidate-deployment"
  Environment = "Production"
  Branch = "main"
  Source = "eedf9ea"
  Deployment = "https://candidate-deployment.pages.dev"
  Status = "1 hour ago"
}
Assert (Test-CompletedProductionRelease -ReleaseId $releaseId -CommitSha $candidateSha -ManifestSha256 $candidateManifestSha -SourceOutputSha256 $candidateOutputSha -ReleaseRecord $completedRecord -LiveMarker $candidateMarker -Deployments @($candidateDeployment)) "An exact completed release was not recognized for a safe retry no-op."

$baselineMismatchStillRefused = $false
try {
  Get-VerifiedRollbackMarker -MarkerUrl "https://store.example/trg-release.json" -ExpectedCommitSha $expectedSha -DeploymentSource "eedf9ea" -Fetch { param($uri) [pscustomobject]@{ StatusCode = 200; ContentType = "application/json"; Content = $candidateMarker | ConvertTo-Json -Compress } }
} catch {
  $baselineMismatchStillRefused = $true
}
Assert $baselineMismatchStillRefused "A changed live Production source was accepted as the original rollback baseline."

Assert (-not (Test-CompletedProductionRelease -ReleaseId $releaseId -CommitSha $candidateSha -ManifestSha256 $candidateManifestSha -SourceOutputSha256 $candidateOutputSha -ReleaseRecord $completedRecord -LiveMarker ([pscustomobject]@{ releaseId = $releaseId; commitSha = $expectedSha; sourceOutputSha256 = $candidateOutputSha }) -Deployments @($candidateDeployment))) "A completed-release resume accepted a marker with a different commit SHA."
Assert (-not (Test-CompletedProductionRelease -ReleaseId $releaseId -CommitSha $candidateSha -ManifestSha256 $candidateManifestSha -SourceOutputSha256 $candidateOutputSha -ReleaseRecord $completedRecord -LiveMarker ([pscustomobject]@{ releaseId = $releaseId; commitSha = $candidateSha; sourceOutputSha256 = ("b" * 64) }) -Deployments @($candidateDeployment))) "A completed-release resume accepted a different static-output fingerprint."
Assert (-not (Test-CompletedProductionRelease -ReleaseId $releaseId -CommitSha $candidateSha -ManifestSha256 $candidateManifestSha -SourceOutputSha256 $candidateOutputSha -ReleaseRecord $completedRecord -LiveMarker $candidateMarker -Deployments @([pscustomobject]@{ Id = "other-deployment"; Environment = "Production"; Branch = "main"; Source = "eedf9ea"; Deployment = "https://other-deployment.pages.dev"; Status = "1 hour ago" }))) "A completed-release resume accepted the wrong deployment ID."
Assert (-not (Test-CompletedProductionRelease -ReleaseId $releaseId -CommitSha $candidateSha -ManifestSha256 $candidateManifestSha -SourceOutputSha256 $candidateOutputSha -ReleaseRecord $completedRecord -LiveMarker $candidateMarker -Deployments @([pscustomobject]@{ Id = "candidate-deployment"; Environment = "Production"; Branch = "main"; Source = "eedf9ea"; Deployment = "https://candidate-deployment.pages.dev"; Status = "Failure" }))) "A completed-release resume accepted a failed deployment."

Write-Output "Release rollback marker tests passed."
