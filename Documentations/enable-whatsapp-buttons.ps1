$ErrorActionPreference = 'Stop'
$env:PM2_HOME = 'C:\Users\rpdadm\.pm2'
Set-Location 'C:\Users\rpdadm\Desktop\Live SSL API Port 8093\SmartRPD'
$waProcesses = pm2.cmd jlist | Out-String | ConvertFrom-Json -AsHashtable
if ($LASTEXITCODE -ne 0) { throw 'Could not read PM2 processes' }
$waApi = @($waProcesses | Where-Object { $_['name'] -eq 'smartrpd-api' })
if ($waApi.Count -ne 1) { throw 'Expected one production API' }
foreach ($waKey in $waApi[0]['pm2_env'].Keys) {
    if ($waKey -like 'WHATSAPP_*') {
        [Environment]::SetEnvironmentVariable($waKey, [string]$waApi[0]['pm2_env'][$waKey], 'Process')
    }
}
$waCheck = @'
const mysql=require('mysql2');
const config=require('./config/db.config');
const fs=require('node:fs');
(async()=>{
 if(!fs.existsSync('./utils/whatsapp-menu.js')) throw Error('Deploy the button implementation first');
 const pool=mysql.createPool({host:config.HOST,port:config.PORT||3306,user:config.USER,password:config.PASSWORD,database:config.DB}).promise();
 try {await pool.execute('SELECT reply_payload FROM whatsapp_events LIMIT 0');}
 finally {await pool.end();}
})().catch(error=>{console.error(error.code||error.message);process.exitCode=1;});
'@
$waCheck | node -
if ($LASTEXITCODE -ne 0) { throw 'Readiness check failed. Apply the button SQL migration and deploy first.' }
$env:WHATSAPP_INTERACTIVE_ENABLED = 'true'
# Keep the current approved notification template until a button template is approved.
pm2.cmd restart smartrpd-api --update-env
if ($LASTEXITCODE -ne 0) { throw 'API restart failed' }
pm2.cmd save
if ($LASTEXITCODE -ne 0) { throw 'PM2 save failed' }
Write-Host 'Interactive replies enabled. Account, sender, template and case access were preserved.'
