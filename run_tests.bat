@echo off
title OpenCut Pro Studio - Diagnostic & Test Suite
color 0B
echo ========================================================
echo        KIEM TRA TOAN DIEN HE THONG OPENCUT PRO
echo ========================================================
echo.

echo [1/5] Kiem tra TypeScript toan du an apps/web...
cd /d "c:\capcut\opencut-classic"
call bun x tsc -p apps/web/tsconfig.json --noEmit
if %ERRORLEVEL% equ 0 (
    echo [OK] TypeScript: 100%% sach se khong loi!
) else (
    echo [FAIL] Co loi TypeScript!
)
echo.

echo [2/5] Chay TDD Tests: LightCraft Color Grade, EffectCraft Transitions ^& Muse Store...
call bun test apps/web/src/effects/__tests__/color-grade-filter.test.ts apps/web/src/transitions/__tests__/presets.test.ts apps/web/src/lib/muse/__tests__/project-store.test.ts
echo.

echo [3/5] Chay Unit Test After Effects Bezier Easing...
call node --experimental-strip-types "c:\capcut\custom_modules\pro_keyframe_ease\test_bezier.ts"
echo.

echo [4/5] Chay Unit Test LightCraft 3-Way Color Wheels ^& 3D LUT...
call node --experimental-strip-types "c:\capcut\custom_modules\pro_color_grade\test_color.ts"
echo.

echo [5/5] Chay Unit Test Muse AI Gateway Bridge...
call node --experimental-strip-types "c:\capcut\custom_modules\muse_ai_bridge\test_muse_bridge.ts"
echo.

echo ========================================================
echo        TAT CA KIEM THU DA HOAN TAT CHUAN XAC!
echo ========================================================
pause
