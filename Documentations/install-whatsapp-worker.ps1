[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidatePattern('^[0-9]+$')][string]$ExpectedAccountId,
    [Parameter(Mandatory=$true)][ValidatePattern('^[0-9]+$')][string]$ExpectedPhoneNumberId,
    [switch]$Upgrade,
    [string]$ApiPath = 'C:\Users\rpdadm\Desktop\Live SSL API Port 8093\SmartRPD',
    [string]$RuntimePath = 'C:\Users\rpdadm\.smartrpd-whatsapp'
)

$ErrorActionPreference = 'Stop'
$env:PM2_HOME = 'C:\Users\rpdadm\.pm2'
if (!(Test-Path -LiteralPath (Join-Path $ApiPath 'scripts\whatsapp-worker.js'))) {
    throw 'The deployed WhatsApp worker is missing.'
}
$waNode = (Get-Command node.exe -ErrorAction Stop).Source
$waPm2 = (Get-Command pm2.cmd -ErrorAction Stop).Source
$waCheck = & $waPm2 jlist | Out-String
if ($LASTEXITCODE -ne 0) { throw 'Cannot read PM2 processes.' }
$waProcesses = $waCheck | ConvertFrom-Json -AsHashtable
$waApi = @($waProcesses | Where-Object { $_['name'] -eq 'smartrpd-api' })
if ($waApi.Count -ne 1 -or $waApi[0]['pm2_env']['status'] -ne 'online') {
    throw 'Expected one online smartrpd-api process.'
}
if ($waApi[0]['pm2_env']['WHATSAPP_ACCOUNT_ID'] -ne $ExpectedAccountId -or $waApi[0]['pm2_env']['WHATSAPP_PHONE_NUMBER_ID'] -ne $ExpectedPhoneNumberId) {
    throw 'The API account or sender does not match the supplied IDs.'
}
if (@($waProcesses | Where-Object { $_['name'] -eq 'smartrpd-whatsapp-worker' }).Count) {
    if (!$Upgrade) { throw 'Worker exists. Use -Upgrade to replace only the WhatsApp worker.' }
    & $waPm2 stop smartrpd-whatsapp-worker
    if ($LASTEXITCODE -ne 0) { throw 'Worker stop failed.' }
    & $waPm2 delete smartrpd-whatsapp-worker
    if ($LASTEXITCODE -ne 0) { throw 'Worker delete failed.' }
}
New-Item -ItemType Directory -Path $RuntimePath -Force | Out-Null
$waRunner = Join-Path $RuntimePath 'worker-loop.cjs'
if (Test-Path -LiteralPath $waRunner) {
    if (!$Upgrade) { throw 'Runner exists. Use -Upgrade.' }
    Copy-Item -LiteralPath $waRunner -Destination ($waRunner + '.' + (Get-Date -Format 'yyyyMMddHHmmss') + '.bak')
}
$waSource = @'
const {execSync, spawn} = require('node:child_process');
const path = require('node:path');
const apiPath = process.argv[2];
let stopping = false;
let timer;
let child;
function stop() {
  stopping = true;
  clearTimeout(timer);
  // Let an in-flight worker finish to preserve outbox send accounting.
  if (!child) process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('message', message => { if (message === 'shutdown') stop(); });
function run() {
  if (stopping) return;
  try {
    const rows = JSON.parse(execSync('pm2.cmd jlist', {
      encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024,
      windowsHide: true
    }));
    const apis = rows.filter(row => row.name === 'smartrpd-api');
    if (apis.length !== 1 || apis[0].pm2_env.status !== 'online') {
      throw new Error('API_NOT_ONLINE');
    }
    const settings = apis[0].pm2_env;
    if (settings.WHATSAPP_ENABLED !== 'true' ||
        settings.WHATSAPP_ACCOUNT_ID !== '@@ACCOUNT@@' ||
        settings.WHATSAPP_PHONE_NUMBER_ID !== '@@PHONE@@') {
      throw new Error('EXPECTED_ACCOUNT_NOT_ENABLED');
    }
    const env = {...process.env};
    for (const key of Object.keys(env)) if (key.startsWith('WHATSAPP_')) delete env[key];
    for (const [key, value] of Object.entries(settings)) {
      if (key.startsWith('WHATSAPP_') && typeof value === 'string') env[key] = value;
    }
    child = spawn(process.execPath, [path.join(apiPath, 'scripts', 'whatsapp-worker.js')], {
      cwd: apiPath, env, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit']
    });
    let spawnFailed = false;
    child.on('error', () => { spawnFailed = true; console.error('WhatsApp worker could not start'); });
    child.on('close', code => {
      child = null;
      console.log(`WhatsApp cycle ${!spawnFailed && code === 0 ? 'completed' : 'failed'}`);
      if (stopping) process.exit(0);
      timer = setTimeout(run, 60000);
    });
  } catch (_) {
    // Never print PM2 output, environment values, tokens or command payloads.
    console.error('WhatsApp cycle skipped: check API status, account/sender settings and PM2 availability');
    timer = setTimeout(run, 60000);
  }
}
run();
'@
$waSource = $waSource.Replace('@@ACCOUNT@@', $ExpectedAccountId).Replace('@@PHONE@@', $ExpectedPhoneNumberId)
Set-Content -LiteralPath $waRunner -Value $waSource -Encoding utf8
& $waNode --check $waRunner
if ($LASTEXITCODE -ne 0) { throw 'Worker runner syntax check failed.' }
& $waPm2 start $waRunner --name smartrpd-whatsapp-worker --time --kill-timeout 900000 -- $ApiPath
if ($LASTEXITCODE -ne 0) { throw 'PM2 worker start failed.' }
& $waPm2 save
if ($LASTEXITCODE -ne 0) { throw 'PM2 save failed.' }
Write-Host 'Worker installed. It runs serially, waiting 60 seconds after each cycle.'
Write-Host 'Outgoing delivery follows WHATSAPP_SEND_ENABLED in the live API process.'
Write-Host 'Inspect: pm2.cmd logs smartrpd-whatsapp-worker --lines 20 --nostream'
Write-Host 'Pause:   pm2.cmd stop smartrpd-whatsapp-worker'
Write-Host 'Resume:  pm2.cmd restart smartrpd-whatsapp-worker'

