# Applies a new version of the app: installs packages, updates the database tables, rebuilds.
# Close the "2 - Start app" window first. Your data is kept.
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")
function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "`n$t" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }
if (-not (Test-Path ".env")) { Fail "No .env found - run '1 - Setup.bat' first." }
Step "Installing packages"; npm install; if ($LASTEXITCODE -ne 0) { Fail "npm install failed." }
Step "Updating database tables (existing data is kept)"; npm run db:migrate; if ($LASTEXITCODE -ne 0) { Fail "Database update failed." }
Step "Adding any new categories"; npm run db:seed; if ($LASTEXITCODE -ne 0) { Fail "Seeding failed." }
Step "Building the app"; npm run build; if ($LASTEXITCODE -ne 0) { Fail "Build failed." }
Write-Host "`nUpdate complete. Start the app with '2 - Start app.bat'." -ForegroundColor Green
Read-Host "Press Enter to close"
