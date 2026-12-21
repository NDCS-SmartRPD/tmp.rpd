[CmdletBinding()]
param([switch]$Submit)
$ErrorActionPreference = 'Stop'
$env:PM2_HOME = 'C:\Users\rpdadm\.pm2'
$waProcesses = pm2.cmd jlist | Out-String | ConvertFrom-Json -AsHashtable
if ($LASTEXITCODE -ne 0) { throw 'Cannot read PM2 processes' }
$waApi = @($waProcesses | Where-Object { $_['name'] -eq 'smartrpd-api' })
if ($waApi.Count -ne 1) { throw 'Expected one production API process' }
$waSettings = $waApi[0]['pm2_env']
if ($waSettings['WHATSAPP_ACCOUNT_ID'] -ne '1749677986750341') { throw 'This demonstration is restricted to the Meta test account' }
$waVersion = [string]$waSettings['WHATSAPP_GRAPH_VERSION']
if ($waVersion -notmatch '^v\d+\.\d+$') { throw 'Invalid configured Graph API version' }
if ([string]::IsNullOrWhiteSpace([string]$waSettings['WHATSAPP_ACCESS_TOKEN'])) { throw 'The server token is missing' }
$waTemplate = @{
    name = 'smartrpd_review_demo_' + (Get-Date -Format 'yyyyMMddHHmmss')
    language = 'en'
    category = 'UTILITY'
    components = @(
        @{type='BODY';text='A research demonstration case update is available in SmartRPD. Tap Open updates to review your authorized cases. Reply STOP to stop notifications.'},
        @{type='BUTTONS';buttons=@(@{type='QUICK_REPLY';text='Open updates'})}
    )
}
if (!$Submit) {
    Write-Host 'Preview only. Nothing has been submitted or sent. Use -Submit to create a new test template.'
    $waTemplate | ConvertTo-Json -Depth 8
    return
}
$waHeaders = @{Authorization='Bearer ' + $waSettings['WHATSAPP_ACCESS_TOKEN']}
$waEndpoint = 'https://graph.facebook.com/' + $waVersion + '/1749677986750341/message_templates'
try {
    $waCreated = Invoke-RestMethod -Method Post -Uri $waEndpoint -Headers $waHeaders -ContentType 'application/json' -Body ($waTemplate | ConvertTo-Json -Depth 8)
    [pscustomobject]@{id=$waCreated.id;name=$waTemplate.name;status=$waCreated.status;category=$waCreated.category}
    $waReadUri = $waEndpoint + '?name=' + [Uri]::EscapeDataString($waTemplate.name) + '&fields=id,name,status,language,category'
    $waRead = Invoke-RestMethod -Method Get -Uri $waReadUri -Headers $waHeaders
    $waRead.data | Select-Object id,name,status,language,category
} catch {
    # Do not print request headers, stored PM2 settings or access tokens.
    if ($_.ErrorDetails.Message) {
        try {
            $waError = $_.ErrorDetails.Message | ConvertFrom-Json
            throw ('Meta rejected the request. Code: ' + $waError.error.code + '; subcode: ' + $waError.error.error_subcode)
        } catch { throw 'Meta template request failed. Check token permissions, account access and template naming in Meta.' }
    }
    throw 'Meta template request failed. Check connectivity and Meta permissions.'
} finally { $waHeaders = $null; $waSettings = $null; $waApi = $null; $waProcesses = $null }
