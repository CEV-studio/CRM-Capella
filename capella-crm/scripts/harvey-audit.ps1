$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '..')
try {
    $secret = Read-Host 'Jeton Notion en lecture seule' -AsSecureString
    try {
        $env:HARVEY_NOTION_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
        npm.cmd run --silent harvey:audit-notion
        if ($LASTEXITCODE -ne 0) { throw 'Diagnostic interrompu. Index inchangé.' }
    } finally {
        Remove-Item -LiteralPath Env:HARVEY_NOTION_TOKEN -ErrorAction SilentlyContinue
        $secret.Dispose()
    }
} finally {
    Pop-Location
}
