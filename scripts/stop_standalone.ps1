$ErrorActionPreference = "SilentlyContinue"

Write-Host "========================================================" -ForegroundColor Red
Write-Host "  OPENCUT PRO STUDIO - STOPPING SERVICES..." -ForegroundColor Red
Write-Host "========================================================" -ForegroundColor Red

$stoppedAny = $false

$portPids = Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($procId in $portPids) {
	if ($procId -gt 0) {
		Write-Host "[*] Stopping OpenCut Server on port 3000 (PID $procId)..." -ForegroundColor Yellow
		Stop-Process -Id $procId -Force
		$stoppedAny = $true
	}
}

foreach ($procName in @("ngrok", "cloudflared")) {
	$procs = Get-Process -Name $procName
	foreach ($p in $procs) {
		Write-Host "[*] Stopping $procName tunnel (PID $($p.Id))..." -ForegroundColor Yellow
		Stop-Process -Id $p.Id -Force
		$stoppedAny = $true
	}
}

$wrapperProcs = Get-CimInstance Win32_Process | Where-Object {
	$_.Name -match "powershell|pwsh|cmd" -and $_.CommandLine -like "*run_standalone.ps1*" -and $_.ProcessId -ne $PID
}
foreach ($wp in $wrapperProcs) {
	Stop-Process -Id $wp.ProcessId -Force
	$stoppedAny = $true
}

if (-not $stoppedAny) {
	Write-Host "[=] Khong co server hoac tunnel nao dang chay (da tat san)." -ForegroundColor Gray
} else {
	Start-Sleep -Milliseconds 500
	$still3000 = Get-NetTCPConnection -LocalPort 3000 -State Listen
	$stillNgrok = Get-Process -Name "ngrok"
	if (-not $still3000 -and -not $stillNgrok) {
		Write-Host "[OK] Da TAT SACH OpenCut Server + ngrok tunnel!" -ForegroundColor Green
	} else {
		Write-Host "[!] Mot so tien trinh van con, thu chay lai voi quyen Admin." -ForegroundColor DarkYellow
	}
}
