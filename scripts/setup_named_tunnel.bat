@echo off
title OpenCut Pro Studio - Cloudflare Named Tunnel Setup
echo ========================================================
echo   SETUP PERMANENT DOMAIN (CLOUDFLARE NAMED TUNNEL)
echo ========================================================
echo.
echo Yêu cầu: Ban can co 1 domain dang quan ly DNS tren Cloudflare.
echo.
set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"
if not exist "%CF%" (
  echo [!] Khong tim thay cloudflared.exe tai "%CF%"
  pause
  exit /b 1
)

echo [1/4] Mo trinh duyet de dang nhap tai khoan Cloudflare...
"%CF%" tunnel login
if errorlevel 1 exit /b 1

echo.
echo [2/4] Tao Named Tunnel ten "opencut"...
"%CF%" tunnel create opencut

echo.
set /p DOMAIN="Nhap subdomain muon gan (vd: studio.yourdomain.com): "
echo [3/4] Tro DNS %DOMAIN% ve tunnel "opencut"...
"%CF%" tunnel route dns opencut %DOMAIN%

echo.
echo [4/4] Ghi cau hinh vao "%USERPROFILE%\.cloudflared\config.yml"...
for /f "tokens=*" %%f in ('dir /b /o-d "%USERPROFILE%\.cloudflared\*.json" 2^>nul') do (
  set "CREDS=%USERPROFILE%\.cloudflared\%%f"
  goto :foundcreds
)
:foundcreds

if "%CREDS%"=="" (
  echo [!] Khong tim thay file JSON credentials trong %USERPROFILE%\.cloudflared\
  pause
  exit /b 1
)

(
  echo tunnel: opencut
  echo credentials-file: %CREDS%
  echo.
  echo ingress:
  echo   - hostname: %DOMAIN%
  echo     service: http://localhost:3000
  echo   - service: http_status:404
) > "%USERPROFILE%\.cloudflared\config.yml"

echo.
echo [+] Hoan tat! Tu nay khi chay start_studio.bat se tu dong dung domain co dinh: https://%DOMAIN%
pause
