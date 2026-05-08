param(
  [int]$Port = 5173,
  [string]$HostAddress = "127.0.0.1"
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$LocalTools = Join-Path $ProjectRoot ".local-tools"
$NpmCache = Join-Path $ProjectRoot ".local-npm-cache"
$NpmPrefix = Join-Path $ProjectRoot ".local-npm-prefix"
$NpmVersion = "10.9.2"

function Find-Node {
  $codexNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
  if (Test-Path $codexNode) {
    return $codexNode
  }

  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) {
    try {
      & $nodeCommand.Source --version | Out-Null
      return $nodeCommand.Source
    } catch {
      Write-Warning "Found node on PATH, but it could not be executed: $($nodeCommand.Source)"
    }
  }

  throw "Node.js was not found on PATH, and the Codex bundled Node runtime was not found. Install Node.js 18+ or run this from Codex after workspace dependencies are installed."
}

function Ensure-LocalNpm {
  $npmCommand = Get-Command npm -ErrorAction SilentlyContinue
  if ($npmCommand) {
    return @{ File = $npmCommand.Source; ArgsPrefix = @() }
  }

  $npmCli = Join-Path $LocalTools "npm\package\bin\npm-cli.js"
  if (!(Test-Path $npmCli)) {
    New-Item -ItemType Directory -Force $LocalTools | Out-Null
    $archive = Join-Path $LocalTools "npm-$NpmVersion.tgz"
    Write-Host "npm was not found on PATH. Downloading npm $NpmVersion into .local-tools..."
    Invoke-WebRequest -Uri "https://registry.npmjs.org/npm/-/npm-$NpmVersion.tgz" -OutFile $archive
    $npmDir = Join-Path $LocalTools "npm"
    if (Test-Path $npmDir) {
      Remove-Item -LiteralPath $npmDir -Recurse -Force
    }
    New-Item -ItemType Directory -Force $npmDir | Out-Null
    tar -xzf $archive -C $npmDir
  }

  return @{ File = $script:NodePath; ArgsPrefix = @($npmCli) }
}

$script:NodePath = Find-Node
$NodeBin = Split-Path -Parent $script:NodePath
$env:Path = "$NodeBin;$env:Path"
$env:npm_config_cache = $NpmCache
$env:npm_config_prefix = $NpmPrefix
$env:npm_config_global = "false"

New-Item -ItemType Directory -Force $NpmCache, $NpmPrefix | Out-Null
$npm = Ensure-LocalNpm

if (!(Test-Path (Join-Path $ProjectRoot "node_modules"))) {
  Write-Host "Installing dependencies locally with npm ci..."
  & $npm.File @($npm.ArgsPrefix + @("ci"))
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}

Write-Host "Starting StockChef POS at http://${HostAddress}:$Port"
Write-Host "Press Ctrl+C to stop the server."
& $npm.File @($npm.ArgsPrefix + @("run", "dev", "--", "--host", $HostAddress, "--port", "$Port"))
exit $LASTEXITCODE
