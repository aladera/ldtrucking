# Starts the app at http://localhost:3000 (keep this window open while you use it).
Set-Location (Resolve-Path "$PSScriptRoot\..\..")
if (-not (Test-Path ".next\BUILD_ID")) { npm run build }
Start-Process "http://localhost:3000"
npm start
