$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
$env:PYTHONIOENCODING = 'utf-8'
$azPath = [string]$env:FLOWSLATE_AZ
if ([string]::IsNullOrWhiteSpace($azPath)) {
    $existing = Get-Command az.cmd -ErrorAction SilentlyContinue
    if ($existing) { $azPath = $existing.Source }
}
if ([string]::IsNullOrWhiteSpace($azPath) -or -not (Test-Path -LiteralPath $azPath -PathType Leaf)) {
    exit 127
}
$azArgs = @((ConvertFrom-Json $env:FLOWSLATE_AZ_ARGS) | ForEach-Object { [string]$_ })
& $azPath @azArgs
exit $LASTEXITCODE
