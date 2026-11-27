param(
	[switch]$Rebuild,
	[switch]$Dev,
	[switch]$NoTunnel,
	[switch]$UseCloudflare
)

$ErrorActionPreference = "Stop"

$RootDir = "c:\capcut"
$RepoDir = Join-Path $RootDir "opencut-classic"
$WebDir = Join-Path $RepoDir "apps\web"
$StandaloneRoot = Join-Path $WebDir ".next\standalone"
$StandaloneWeb = Join-Path $StandaloneRoot "apps\web"
$ServerJs = Join-Path $StandaloneWeb "server.js"
$EnvLocalPath = Join-Path $WebDir ".env.local"
$CloudflaredExe = "C:\Program Files (x86)\cloudflared\cloudflared.exe"
$NgrokConfig = Join-Path $env:LOCALAPPDATA "ngrok\ngrok.yml"
$NgrokStaticFile = Join-Path $RootDir "ngrok_domain.txt"
$TunnelUrlFile = Join-Path $RootDir "tunnel_url.txt"
$TunnelLogFile = Join-Path $RootDir "cloudflared.log"

function Resolve-NgrokExe {
	$cmd = Get-Command ngrok -ErrorAction SilentlyContinue
	if ($cmd) { return $cmd.Source }
	$wingetMatch = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages") -Filter "ngrok.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
	if ($wingetMatch) { return $wingetMatch.FullName }
	return $null
}

function Import-EnvFile {
	param([string]$Path)
	if (-not (Test-Path $Path)) { return }
	foreach ($rawLine in Get-Content -Path $Path -Encoding UTF8) {
		$line = $rawLine.Trim()
		if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith("#")) { continue }
		$idx = $line.IndexOf("=")
		if ($idx -lt 1) { continue }
		$key = $line.Substring(0, $idx).Trim()
		$val = $line.Substring($idx + 1).Trim()
		if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
			if ($val.Length -ge 2) {
				$val = $val.Substring(1, $val.Length - 2)
			}
		}
		[Environment]::SetEnvironmentVariable($key, $val, "Process")
	}
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  OPENCUT PRO STUDIO - PRODUCTION LAUNCHER" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

Import-EnvFile -Path $EnvLocalPath

if (-not $NoTunnel) {
	$namedConfig = Join-Path $env:USERPROFILE ".cloudflared\config.yml"
	$namedCert = Join-Path $env:USERPROFILE ".cloudflared\cert.pem"
	$ngrokExe = Resolve-NgrokExe

	if ((Test-Path $namedConfig) -and (Test-Path $namedCert)) {
		Write-Host "[*] Starting Cloudflare Named Tunnel (fixed domain)..." -ForegroundColor Green
		Start-Process -FilePath $CloudflaredExe -ArgumentList @("tunnel", "run", "opencut") -WindowStyle Minimized
	} elseif (-not $UseCloudflare -and $ngrokExe -and (Test-Path $NgrokConfig)) {
		$staticUrl = $env:NGROK_STATIC_URL
		if ([string]::IsNullOrWhiteSpace($staticUrl) -and (Test-Path $NgrokStaticFile)) {
			$staticUrl = (Get-Content $NgrokStaticFile -Raw -ErrorAction SilentlyContinue).Trim()
		}

		$existingHttps = $null
		try {
			$existingTunnels = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 1
			$existingHttps = ($existingTunnels.tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1).public_url
		} catch {}

		$detectedUrl = $null
		if ($existingHttps) {
			Write-Host "[+] Reusing live ngrok HTTPS Tunnel: $existingHttps" -ForegroundColor Green
			$detectedUrl = $existingHttps
		} else {
			$ngrokArgs = @("http", "3000")
			if (-not [string]::IsNullOrWhiteSpace($staticUrl)) {
				Write-Host "[*] Starting ngrok HTTPS Tunnel (PINNED static URL: $staticUrl -> http://localhost:3000)..." -ForegroundColor Green
				$ngrokArgs += @("--url", $staticUrl)
			} else {
				Write-Host "[*] Starting ngrok HTTPS Tunnel (http://localhost:3000)..." -ForegroundColor Green
			}
			Start-Process -FilePath $ngrokExe -ArgumentList $ngrokArgs -WindowStyle Minimized

			for ($i = 0; $i -lt 20; $i++) {
				Start-Sleep -Milliseconds 600
				try {
					$tunnels = Invoke-RestMethod -Uri "http://127.0.0.1:4040/api/tunnels" -TimeoutSec 2
					$httpsTunnel = $tunnels.tunnels | Where-Object { $_.public_url -like "https://*" } | Select-Object -First 1
					if ($httpsTunnel) {
						$detectedUrl = $httpsTunnel.public_url
						break
					}
				} catch {}
			}
		}

		if ($detectedUrl) {
			Set-Content -Path $TunnelUrlFile -Value $detectedUrl -Encoding UTF8
			Write-Host "[+] Public Studio URL : $detectedUrl/projects" -ForegroundColor Yellow
			Write-Host "[+] Public Muse API   : $detectedUrl/api/muse" -ForegroundColor Yellow
			Write-Host "[+] Tool Schema URL   : $detectedUrl/api/muse?format=schema" -ForegroundColor Yellow
			Write-Host "[+] Saved live URL to : $TunnelUrlFile" -ForegroundColor Gray
		} else {
			Write-Host "[!] ngrok is still connecting; check http://127.0.0.1:4040 in a few seconds." -ForegroundColor DarkYellow
		}
	} elseif (Test-Path $CloudflaredExe) {
		Write-Host "[*] Starting Cloudflare Quick Tunnel (http://localhost:3000)..." -ForegroundColor Green
		if (Test-Path $TunnelLogFile) { Remove-Item $TunnelLogFile -Force -ErrorAction SilentlyContinue }
		Start-Process -FilePath $CloudflaredExe -ArgumentList @("tunnel", "--url", "http://localhost:3000", "--logfile", $TunnelLogFile) -WindowStyle Minimized

		$detectedUrl = $null
		for ($i = 0; $i -lt 20; $i++) {
			Start-Sleep -Milliseconds 750
			if (Test-Path $TunnelLogFile) {
				$content = Get-Content $TunnelLogFile -Raw -ErrorAction SilentlyContinue
				if ($content -match "https://[a-z0-9-]+\.trycloudflare\.com") {
					$detectedUrl = $Matches[0]
					break
				}
			}
		}

		if ($detectedUrl) {
			Set-Content -Path $TunnelUrlFile -Value $detectedUrl -Encoding UTF8
			Write-Host "[+] Public Studio URL : $detectedUrl/projects" -ForegroundColor Yellow
			Write-Host "[+] Public Muse API   : $detectedUrl/api/muse" -ForegroundColor Yellow
			Write-Host "[+] Tool Schema URL   : $detectedUrl/api/muse?format=schema" -ForegroundColor Yellow
			Write-Host "[+] Saved live URL to : $TunnelUrlFile" -ForegroundColor Gray
		} else {
			Write-Host "[!] Tunnel is still connecting; check $TunnelLogFile in a few seconds." -ForegroundColor DarkYellow
		}
	}
}

if ($Dev) {
	Write-Host "[*] Starting in DEV mode (bun run dev:web)..." -ForegroundColor Yellow
	Set-Location $RepoDir
	& bun run dev:web
	exit $LASTEXITCODE
}

if ($Rebuild -or -not (Test-Path $ServerJs)) {
	Write-Host "[*] Building OpenCut production standalone bundle..." -ForegroundColor Yellow
	Set-Location $RepoDir
	& bun run build:web
	if ($LASTEXITCODE -ne 0) {
		throw "Production build failed with exit code $LASTEXITCODE"
	}
}

# Sync static assets and public directory required by Next.js standalone mode
$StaticSrc = Join-Path $WebDir ".next\static"
$StaticDst = Join-Path $StandaloneWeb ".next\static"
$PublicSrc = Join-Path $WebDir "public"
$PublicDst = Join-Path $StandaloneWeb "public"

if (Test-Path $StaticSrc) {
	New-Item -ItemType Directory -Force -Path $StaticDst | Out-Null
	Copy-Item -Path (Join-Path $StaticSrc "*") -Destination $StaticDst -Recurse -Force
}
if (Test-Path $PublicSrc) {
	New-Item -ItemType Directory -Force -Path $PublicDst | Out-Null
	Copy-Item -Path (Join-Path $PublicSrc "*") -Destination $PublicDst -Recurse -Force
}

$env:NODE_ENV = "production"
$env:PORT = "3000"
$env:HOSTNAME = "0.0.0.0"

if ([string]::IsNullOrWhiteSpace($env:OPENCUT_WORKSPACE_ROOT)) {
	$env:OPENCUT_WORKSPACE_ROOT = $RootDir
}
if ([string]::IsNullOrWhiteSpace($env:MUSE_PROJECTS_DIR)) {
	$env:MUSE_PROJECTS_DIR = Join-Path $RootDir "custom_modules\muse_projects"
}

Write-Host "[*] Serving Production Standalone Server on http://localhost:3000" -ForegroundColor Green
if (-not [string]::IsNullOrWhiteSpace($env:MUSE_API_KEY)) {
	Write-Host "[*] Auth Mode : Bearer / x-api-key enabled (MUSE_API_KEY set in .env.local)" -ForegroundColor Cyan
} else {
	Write-Host "[*] Auth Mode : open (MUSE_API_KEY not set)" -ForegroundColor DarkYellow
}

$existingListener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($existingListener) {
	Write-Host "[+] OpenCut Studio is ALREADY running on http://localhost:3000 (PID $($existingListener.OwningProcess))." -ForegroundColor Green
	Write-Host "[*] Close this window safely; run Tat_OpenCut_Studio.bat on Desktop when you want to stop." -ForegroundColor Yellow
	exit 0
}

Set-Location $StandaloneRoot
& bun (Join-Path "apps\web" "server.js")
