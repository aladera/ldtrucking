# Dumlan Trucking FMS - one-time setup on Windows.
# Run from the project folder:   powershell -ExecutionPolicy Bypass -File scripts\windows\setup.ps1
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path "$PSScriptRoot\..\..")

function Step($t) { Write-Host "`n== $t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "`n$t" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

Step "Checking Node.js"
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail "Node.js is not installed. Install the LTS version from https://nodejs.org, then run this script again." }
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 20) { Fail "Node.js $(node -v) is too old. Install Node.js 20 or newer from https://nodejs.org." }
Write-Host "Node.js $(node -v) found."

Step "Checking PostgreSQL"
# Use the newest installed version, and the port it is configured to listen on.
$pgDir = Get-ChildItem "C:\Program Files\PostgreSQL\*" -Directory -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName "bin\psql.exe") } |
  Sort-Object { [int]($_.Name -replace '\D', '') } -Descending | Select-Object -First 1
if ($pgDir) { $psql = Join-Path $pgDir.FullName "bin\psql.exe" } else { $psql = Get-Command psql -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source }
if (-not $psql) { Fail "PostgreSQL was not found. Install it from https://www.postgresql.org/download/windows/ (keep 'Command Line Tools' ticked and remember the password you set for 'postgres'), then run this script again." }
$port = "5432"
if ($pgDir) {
  $conf = Join-Path $pgDir.FullName "data\postgresql.conf"
  if (Test-Path $conf) {
    $m = Select-String -Path $conf -Pattern '^\s*port\s*=\s*(\d+)' | Select-Object -First 1
    if ($m) { $port = $m.Matches[0].Groups[1].Value }
  }
}
$ans = Read-Host "Using PostgreSQL at $psql on port $port. Press Enter to accept, or type a different port"
if ($ans) { $port = $ans.Trim() }
$env:PGPORT = $port

$pgPass = Read-Host "Enter the password of the PostgreSQL 'postgres' user (set during PostgreSQL install)"
$env:PGPASSWORD = $pgPass
& $psql -h localhost -U postgres -tAc "select 1" | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "Could not connect to PostgreSQL on localhost:$port with that password. Check the password, or that the PostgreSQL service is running (services.msc)." }

$exists = & $psql -h localhost -U postgres -tAc "select 1 from pg_database where datname='ldtrucking'"
if ($exists -ne "1") { & $psql -h localhost -U postgres -c "create database ldtrucking" | Out-Null; Write-Host "Database 'ldtrucking' created." } else { Write-Host "Database 'ldtrucking' already exists." }

Step "Creating .env"
if (Test-Path ".env") {
  Write-Host ".env already exists - keeping it."
} else {
  $email = Read-Host "Email for the first administrator (e.g. admin@dumlantrucking.ph)"
  do { $adminPw = Read-Host "Password for that administrator (at least 10 characters)" } while ($adminPw.Length -lt 10)
  $bytes = New-Object byte[] 48; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $secret = [Convert]::ToBase64String($bytes)
  $enc = [uri]::EscapeDataString($pgPass)
  $url = "postgresql://postgres:$enc@localhost:$port/ldtrucking?schema=public"
@"
DATABASE_URL="$url"
DIRECT_URL="$url"
AUTH_SECRET="$secret"
SEED_ADMIN_EMAIL="$email"
SEED_ADMIN_PASSWORD="$adminPw"
SEED_ADMIN_NAME="System Administrator"
STORAGE_DRIVER="local"
LOCAL_UPLOAD_DIR="./uploads"
INSECURE_COOKIES="true"
"@ | Set-Content -Encoding ASCII ".env"
  Write-Host ".env written."
}

Step "Installing packages (a few minutes the first time)"
npm install
if ($LASTEXITCODE -ne 0) { Fail "npm install failed - see the messages above." }

Step "Creating tables"
npm run db:migrate
if ($LASTEXITCODE -ne 0) { Fail "Database migration failed." }

Step "Adding categories and the administrator"
npm run db:seed
if ($LASTEXITCODE -ne 0) { Fail "Seeding failed." }

Step "Building the app"
npm run build
if ($LASTEXITCODE -ne 0) { Fail "Build failed." }

Write-Host "`nSetup complete." -ForegroundColor Green
Write-Host "Start the app with:  powershell -ExecutionPolicy Bypass -File scripts\windows\start.ps1"
Write-Host "Then open http://localhost:3000, sign in, and import TruckingDashboard.xlsx under Settings > Excel import."
Read-Host "Press Enter to close"
