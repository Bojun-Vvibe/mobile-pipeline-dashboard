# Build Script for Azure Deployment

$ErrorActionPreference = "Stop"

Write-Host "--- 1. Building Client ---"
Push-Location client
npm install
npm run build
Pop-Location

Write-Host "--- 2. Building Server ---"
Push-Location server
npm install
npm run build
Pop-Location

Write-Host "--- 3. Preparing Artifact Structure ---"
# Create a temp directory for zip content
$tempDir = Join-Path $PSScriptRoot "temp_deploy"
if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force }
New-Item -ItemType Directory -Path $tempDir | Out-Null

# Copy Server Output (dist)
Copy-Item -Path "server/dist" -Destination "$tempDir/dist" -Recurse

# Copy Server package.json and other root files
Copy-Item -Path "server/package.json" -Destination $tempDir
# Copy-Item -Path "server/package-lock.json" -Destination $tempDir # Include if exists

# Copy Client Output (dist) to Server's public folder
$publicDir = Join-Path $tempDir "public"
New-Item -ItemType Directory -Path $publicDir | Out-Null
Copy-Item -Path "client/dist/*" -Destination $publicDir -Recurse

Write-Host "--- 4. Zipping Artifact ---"
$zipFile = Join-Path $PSScriptRoot "deploy.zip"
if (Test-Path $zipFile) { Remove-Item $zipFile -Force }

Compress-Archive -Path "$tempDir/*" -DestinationPath $zipFile

# Cleanup
Remove-Item $tempDir -Recurse -Force

Write-Host "--- SUCCESS ---"
Write-Host "Artifact created at: $zipFile"
Write-Host "Use the instructions in DEPLOY.md to upload this file."
