[CmdletBinding()]
param(
  [switch]$Restart,
  [ValidateRange(1,2147483647)][int]$StartupTimeoutSeconds = 300,
  [ValidateRange(0,2147483647)][int]$MaxOldSpaceSizeMiB = 0
)

$runtimeHelpers = Join-Path $PSScriptRoot 'dsh-web-runtime.ps1'
if (-not (Test-Path -LiteralPath $runtimeHelpers -PathType Leaf)) {
  throw "DSH Web runtime helpers are missing: $runtimeHelpers"
}
. $runtimeHelpers

$sourceRoot = $env:DSH_SOURCE_ROOT
if ([string]::IsNullOrWhiteSpace($sourceRoot)) {
  throw 'DSH_SOURCE_ROOT is required.'
}

$entry = Join-Path $sourceRoot 'apps\cli\src\bin.ts'
if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
  throw "DSH_SOURCE_ROOT does not contain apps\cli\src\bin.ts: $sourceRoot"
}

$port = if ([string]::IsNullOrWhiteSpace($env:DSH_WEB_PORT)) { 3180 } else { [int]$env:DSH_WEB_PORT }
if ($port -lt 1 -or $port -gt 65535) {
  throw "DSH_WEB_PORT must be between 1 and 65535: $port"
}

$dshHome = if ([string]::IsNullOrWhiteSpace($env:DSH_HOME)) { Join-Path $HOME '.dsh' } else { $env:DSH_HOME }
$profile = if ([string]::IsNullOrWhiteSpace($env:DSH_WEB_PROFILE)) { 'web' } else { $env:DSH_WEB_PROFILE }
$restartMarker = Join-Path $dshHome "profiles\$profile\.dsh-restart-required"
$mutex = New-Object System.Threading.Mutex($false, "Local\DeepSeekHarness-Web-$port")
$lockTaken = $false
$standardOutputLog = Join-Path $dshHome 'logs\web-host.stdout.log'

# Resolve the Node runtime explicitly instead of trusting PATH order. A harness
# built for one Node major version carries native addons compiled for that
# version's ABI (NODE_MODULE_VERSION); a mismatched interpreter aborts the boot
# with ERR_DLOPEN_FAILED. DSH_NODE_BIN wins, then a well-known absolute install,
# and only then PATH.
# Probe a native addon before anything is stopped, so an ABI mismatch fails
# while the previous host is still serving. Returns $null when no addon is
# available to test (nothing to assert either way).
function Test-NodeRuntimeCompatible {
  param([string]$NodePath, [string]$Root)
  $pnpmDir = Join-Path $Root 'node_modules\.pnpm'
  if (-not (Test-Path -LiteralPath $pnpmDir -PathType Container)) { return $null }
  $addon = Get-ChildItem -LiteralPath $pnpmDir -Directory -Filter 'fs-ext@*' -ErrorAction SilentlyContinue |
    ForEach-Object { Join-Path $_.FullName 'node_modules\fs-ext' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Container } |
    Select-Object -First 1
  if ($null -eq $addon) { return $null }
  $target = ($addon -replace '\\', '/')
  & $NodePath -e "require('$target')" *> $null
  return ($LASTEXITCODE -eq 0)
}

function Test-DshWebHealth {
  $probeUri = "http://127.0.0.1:$port/"
  if (Test-Path -LiteralPath $standardOutputLog -PathType Leaf) {
    # The launcher truncates stdout on each start. Later plugin logs can be arbitrarily long.
    $launch = Select-String -LiteralPath $standardOutputLog -Pattern ('dsh web: (http://127\.0\.0\.1:' + $port + '/\?token=[A-Za-z0-9_-]+)') |
      Select-Object -First 1
    if ($null -ne $launch) {
      $candidate = [Uri]$launch.Matches[0].Groups[1].Value
      if ($candidate.Port -eq $port) { $probeUri = $candidate.AbsoluteUri }
    }
  }
  try {
    $probeSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $response = Invoke-WebRequest -Uri $probeUri -WebSession $probeSession -UseBasicParsing -TimeoutSec 5
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 400
  } catch {
    # A failed HTTP probe is unhealthy; startup retries until its deadline.
    return $false
  }
}

function Wait-DshWebReady {
  param([Parameter(Mandatory=$true)]$Process)
  $deadline = (Get-Date).AddSeconds($StartupTimeoutSeconds)
  do {
    if ($Process.HasExited) { throw "DSH exited during startup. See $standardErrorLog" }
    $owners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
    if ($owners.Count -gt 0) {
      if (@($owners | Where-Object { $_.OwningProcess -ne $Process.Id }).Count) {
        throw "Port $port is occupied by another process."
      }
      if (Test-DshWebHealth) { return }
    }
    Start-Sleep -Seconds 1
  } while ((Get-Date) -lt $deadline)
  throw "DSH did not become healthy on port $port. See $standardErrorLog"
}

try {
  $lockTaken = $mutex.WaitOne([TimeSpan]::FromSeconds(2))
  if (-not $lockTaken) { exit 0 }

  $restartRequired = $Restart -or (Test-Path -LiteralPath $restartMarker -PathType Leaf)
  $standardErrorLog = Join-Path $dshHome 'logs\web-host.stderr.log'
  $node = Resolve-DshNodeRuntime
  $hosts = @(Get-DshWebHostProcesses -NodePath $node -Port $port)
  if ($hosts.Count -gt 1) { throw "Multiple DSH Web processes match port $port." }
  $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
  if ($listeners.Count -and (!$hosts.Count -or @($listeners | Where-Object { $_.OwningProcess -ne $hosts[0].ProcessId }).Count)) {
    throw "Port $port is occupied by another process."
  }
  if ($hosts.Count -and -not $restartRequired) {
    Wait-DshWebReady -Process (Get-Process -Id $hosts[0].ProcessId -ErrorAction Stop)
    exit 0
  }

  # Everything that can fail is checked while the current host is still up.
  $compatible = Test-NodeRuntimeCompatible -NodePath $node -Root $sourceRoot
  if ($compatible -eq $false) {
    throw "Node runtime $node cannot load the harness native addons (ABI mismatch). The running DSH instance was left untouched. Set DSH_NODE_BIN to a matching runtime, or rebuild the addons for this one."
  }

  if ($hosts.Count -and $restartRequired) {
    $hosts | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop }
  }
  $stopDeadline = (Get-Date).AddSeconds(15)
  while (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count -gt 0 -and (Get-Date) -lt $stopDeadline) {
    Start-Sleep -Milliseconds 250
  }
  if (@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue).Count -gt 0) {
    throw "Port $port is still in use after stopping DSH."
  }

  $logDirectory = Join-Path $dshHome 'logs'
  New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null
  $env:NODE_USE_ENV_PROXY = '1'
  $arguments = @('--import', 'tsx/esm', 'apps/cli/src/bin.ts', 'web', '--no-open', '--port', "$port")
  if ($MaxOldSpaceSizeMiB) { $arguments = @("--max-old-space-size=$MaxOldSpaceSizeMiB") + $arguments }
  $process = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $sourceRoot -WindowStyle Hidden -RedirectStandardOutput $standardOutputLog -RedirectStandardError $standardErrorLog -PassThru
  Wait-DshWebReady -Process $process
  Remove-Item -LiteralPath $restartMarker -Force -ErrorAction SilentlyContinue
  exit 0
} finally {
  if ($lockTaken) { $mutex.ReleaseMutex() | Out-Null }
  if ($null -ne $mutex) { $mutex.Dispose() }
}
