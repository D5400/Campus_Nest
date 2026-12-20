$ErrorActionPreference = 'Stop'

$workspace = Split-Path -Parent $PSScriptRoot
Set-Location $workspace

if (-not (Test-Path '.env')) {
    throw 'Create the local .env configuration before starting Campus Nest.'
}

$mysqlBase = Join-Path $env:ProgramFiles 'MySQL\MySQL Server 8.4'
$mysqlServer = Join-Path $mysqlBase 'bin\mysqld.exe'
$mysqlData = Join-Path $env:LOCALAPPDATA 'CampusNest\mysql-data'
$node = Join-Path $env:ProgramFiles 'nodejs\node.exe'

if (-not (Test-Path $mysqlServer) -or -not (Test-Path (Join-Path $mysqlData 'auto.cnf'))) {
    throw 'The local MySQL installation or Campus Nest database directory is unavailable.'
}
if (-not (Test-Path $node)) {
    throw 'Node.js was not found in the default Program Files installation directory.'
}

$listener = Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue
if (-not $listener) {
    $mysqlArguments = @(
        '--no-defaults',
        "--basedir=`"$mysqlBase`"",
        "--datadir=`"$mysqlData`"",
        '--bind-address=127.0.0.1',
        '--port=3306',
        '--mysqlx=0'
    ) -join ' '
    Start-Process -FilePath $mysqlServer -ArgumentList $mysqlArguments -WindowStyle Hidden

    $deadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Seconds 1
        $listener = Get-NetTCPConnection -State Listen -LocalPort 3306 -ErrorAction SilentlyContinue
    } while (-not $listener -and (Get-Date) -lt $deadline)
    if (-not $listener) {
        throw 'MySQL did not start listening on the local database port.'
    }
}

& $node 'src\server.js'
exit $LASTEXITCODE
