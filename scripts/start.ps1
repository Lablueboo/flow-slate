param(
    [ValidateSet('ja', 'th', 'en')][string]$Language,
    [switch]$PrepareOnly,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
if (-not $Language) {
    $UserLanguages = try { (Get-ItemProperty -LiteralPath 'HKCU:\Control Panel\International\User Profile' -Name Languages -ErrorAction Stop).Languages } catch { $null }
    foreach ($Candidate in @($env:FLOWSLATE_LANGUAGE) + @($UserLanguages) + @([Globalization.CultureInfo]::CurrentUICulture.Name, [Globalization.CultureInfo]::CurrentCulture.Name)) {
        if ($null -eq $Candidate) { continue }
        $Code = ([string]$Candidate).Trim().Split([char]'-', [char]'_')[0].ToLowerInvariant()
        if ($Code -in @('ja', 'th', 'en')) { $Language = $Code; break }
    }
    if (-not $Language) { $Language = 'ja' }
}
$Root = Split-Path -Parent $PSScriptRoot
$Messages = $null
$CatalogValid = $false
$Lock = $null
try {
    $Messages = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'launcher-messages.json') -Raw -Encoding UTF8 | ConvertFrom-Json).$Language
    foreach ($Key in @('preparing', 'download', 'verify', 'ready', 'prepared', 'failed', 'unsupported', 'incomplete', 'downloadFailed', 'nodeIntegrity', 'cliIntegrity', 'writable', 'busy', 'serverFailed')) {
        $Value = [string]$Messages.$Key
        if ([string]::IsNullOrWhiteSpace($Value) -or $Value.Length -gt 300 -or $Value -notmatch '^[\x20-\x7E]+$') { throw 'INVALID_CATALOG' }
    }
    $CatalogValid = $true
    if (-not (Test-Path -LiteralPath (Join-Path $Root 'dist/server/main.mjs'))) { throw $Messages.incomplete }
    try { New-Item -ItemType Directory -Path (Join-Path $Root '.runtime') -Force | Out-Null } catch { throw $Messages.writable }
    try {
        $Lock = [IO.File]::Open((Join-Path $Root '.runtime/start.lock'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    } catch { throw $Messages.busy }
    $Tools = & (Join-Path $PSScriptRoot 'ensure-tools.ps1') -Language $Language
    if ($PrepareOnly) { Write-Host $Messages.prepared; exit 0 }
    $env:FLOWSLATE_AZ = $Tools.az
    $env:FLOWSLATE_LANGUAGE = $Language
    $env:FLOWSLATE_OPEN_BROWSER = if ($NoBrowser) { '0' } else { '1' }
    Write-Host $Messages.ready
    & $Tools.node (Join-Path $Root 'dist/server/main.mjs')
    if ($LASTEXITCODE -ne 0) { throw $Messages.serverFailed }
} catch {
    $Reason = 'The launcher could not complete setup. Check your installation and try again.'
    if ($CatalogValid) {
        $Caught = $_.Exception.Message
        foreach ($Key in @('unsupported', 'incomplete', 'downloadFailed', 'nodeIntegrity', 'cliIntegrity', 'writable', 'busy', 'serverFailed')) {
            if ($Caught -ceq [string]$Messages.$Key) { $Reason = [string]$Messages.$Key; break }
        }
    }
    Write-Host "Couldn't start FlowSlate. Check the cause below and see Troubleshooting in docs/USER-GUIDE.en.md." -ForegroundColor Red
    Write-Host $Reason -ForegroundColor Red
    exit 1
} finally { if ($Lock) { $Lock.Dispose() } }
