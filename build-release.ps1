param(
    [string]$Runtime = "win-x64",
    [switch]$SelfContained = $true
)

$ErrorActionPreference = "Stop"
$outDir = Join-Path $PSScriptRoot "releases\$Runtime"

Write-Host "Đang đóng gói GitCore Manager ($Runtime)..." -ForegroundColor Cyan

dotnet publish "GitCoreManager.App\GitCoreManager.App.csproj" `
    -c Release `
    -r $Runtime `
    --self-contained $SelfContained.ToString().ToLower() `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    -o $outDir

if ($LASTEXITCODE -eq 0) {
    Write-Host "Đóng gói thành công tại: $outDir" -ForegroundColor Green
} else {
    throw "Đóng gói thất bại."
}
