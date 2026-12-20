# review-loop.ps1: thin Windows PowerShell 5.1 launcher for review-loop.sh. See README.md.
# It finds Git Bash and forwards every argument to review-loop.sh in the same folder; the loop
# itself lives only in the bash script. Environment variables (REVIEW_ROLE and the rest) pass
# through unchanged.
#   powershell -NoProfile -ExecutionPolicy Bypass -File review-loop.ps1 --no-model

$ErrorActionPreference = 'Stop'

function Find-GitBash {
    $candidates = @()
    if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles 'Git\bin\bash.exe') }
    if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} 'Git\bin\bash.exe') }
    if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Git\bin\bash.exe') }
    $git = Get-Command git.exe -ErrorAction SilentlyContinue
    if ($git) {
        $gitRoot = Split-Path (Split-Path $git.Source -Parent) -Parent
        $candidates += (Join-Path $gitRoot 'bin\bash.exe')
        $candidates += (Join-Path $gitRoot 'usr\bin\bash.exe')
    }
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    return $null
}

$bash = Find-GitBash
if (-not $bash) {
    [Console]::Error.WriteLine('Git Bash was not found (looked under Program Files\Git and beside git.exe).')
    exit 2
}

$script = Join-Path $PSScriptRoot 'review-loop.sh'
if (-not (Test-Path -LiteralPath $script)) {
    [Console]::Error.WriteLine("review-loop.sh is not next to this launcher ($PSScriptRoot).")
    exit 2
}
$script = $script -replace '\\', '/'

& $bash $script @args
exit $LASTEXITCODE
