// Dev-only A/B benchmark. Synthetic fixture only. No production API traffic.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {chromium}=require('playwright');
const f=JSON.parse(fs.readFileSync(process.env.SMART_RPD_SMOKE_FIXTURE,'utf8'));
assert.equal(f.apiOrigin,'https://api.smartrpdai.com');assert.match(f.accounts.owner.uuid,/^smoke_owner_/);
const api=f.apiOrigin+'/api/smartrpd',root=path.resolve(process.env.SMART_RPD_WEB_ROOT),out=process.env.SMART_RPD_BENCHMARK_REPORT;
const report={startedUtc:new Date().toISOString(),note:'Real-dev synthetic regression: deferred analysis, external file revisions, metadata pending/failure/retry. No production API requests.',requests:[],viewers:[],errors:[],productionCalls:0};
const save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2));
async function request(endpoint,payload,method='POST',label='manifest',size=0){
 const t=performance.now(),body=JSON.stringify([{machine_id:f.machineId,uuid:f.accounts.owner.uuid,caseIntID:f.caseId},...(payload?[payload]:[])]);
 const res=await fetch(api+endpoint,{method,headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(180000)});
 const h=performance.now(),text=await res.text(),b=performance.now(),value=JSON.parse(text),end=performance.now();
 report.requests.push({label,size,endpoint,status:res.status,headersMs:h-t,bodyMs:b-h,jsonMs:end-b,totalMs:end-t,bytes:Buffer.byteLength(text),serverTiming:res.headers.get('server-timing')});save();assert.equal(res.status,200);return value;
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(e?'':b);});});

(async()=>{
 await new Promise(r=>server.listen(8089,'localhost',r));
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const ctx=await browser.newContext({viewport:{width:1366,height:900}}),page=await ctx.newPage(),calls=[],errors=[],warnings=[];
 await ctx.addInitScript(({api,account})=>{window.SMARTRPD_API_BASE=api;localStorage.setItem('loggedInUser',JSON.stringify({uuid:account.uuid,username:account.username,isAdmin:0}));},{api,account:f.accounts.owner});
 await ctx.route('https://live.api.smartrpdai.com/**',r=>{report.productionCalls++;return r.abort();});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/mismatch|switch failed/.test(m.text()))warnings.push(m.text());});
 page.on('request',r=>{if(r.url().startsWith(api)&&/\/(files\/manifest|stl\/slot\/get)$/.test(r.url()))calls.push({path:new URL(r.url()).pathname,body:r.postDataJSON()});});
 let release;const gate=new Promise(r=>release=r);
 await page.route('**/dll/compute-occlusion',async r=>{await gate;await r.continue();});
 const checks=[];
 try{
 const detail=await request('/case/get/'+f.caseId,null,'POST','fixture-marker');assert.match(detail.case_id,/^PERF_SMOKE_/);
 const web='http://localhost:8089';await page.goto(web+'/index.html');
 const id=await page.evaluate(async id=>(await import('/src/js/shared/crypt.js')).lol(id),f.caseId);
 await page.goto(web+'/src/pages/ThreeDViewer.html?id='+encodeURIComponent(id));
 await page.waitForFunction(()=>window.viewerLoadTimings?.some(x=>x.stage==='framework/denture mesh loading'),null,{timeout:60000});
 await page.locator('#center-load-button').evaluate(el=>el.click());
 await page.waitForFunction(()=>window.viewerLoadTimings?.some(x=>x.stage==='first scan frame'),null,{timeout:120000});
 const occlusion=page.locator('button[title="Upper jaw occlusion"]');await occlusion.evaluate(el=>el.click());
 assert.equal(await occlusion.isDisabled(),true);checks.push('analysis-waits-with-busy-state');
 release();await page.waitForFunction(()=>window.viewerLoadTimings?.some(x=>x.stage==='case heatmaps ready'),null,{timeout:60000});
 await page.waitForFunction(()=>document.querySelector('button[title="Upper jaw occlusion"]')?.classList.contains('active'));
 assert.equal(await occlusion.isEnabled(),true);checks.push('deferred-occlusion-applies-and-toggle-completes');
 await page.locator('button[title="Lower jaw undercut"]').evaluate(el=>el.click());
 await page.waitForFunction(()=>document.querySelector('button[title="Lower jaw undercut"]')?.classList.contains('active'));checks.push('deferred-undercut-applies');
 const before=calls.filter(x=>x.path.endsWith('/stl/slot/get')).length;
 await request('/stl/slot/',{case_id:f.caseId,slotNumber:2,filename:'synthetic-new-version.stl',data:f.meshData},'POST','external-slot-save');
 await page.locator('#upload-slots-button').evaluate(el=>el.click());
 await page.waitForFunction(()=>document.querySelector('#design-upload-prompt')?.textContent.includes('synthetic-new-version.stl'));
 assert.equal(calls.filter(x=>x.path.endsWith('/stl/slot/get')).length,before);checks.push('external-save-refreshes-upload-metadata-without-file-read');
 await page.locator('#upload-slots-button').evaluate(el=>el.click());
 await page.locator('#center-load-button').evaluate(el=>el.click());
 await page.waitForFunction(()=>window.viewerLoadTimings.filter(x=>x.stage==='framework/denture mesh loading').length===2,null,{timeout:60000});
 assert.equal(calls.filter(x=>x.path.endsWith('/stl/slot/get')).length,before+1);checks.push('changed-version-reloads-only-occupied-slot');
 let releaseManifest;const metaGate=new Promise(r=>releaseManifest=r);
 await page.route('**/files/manifest',async r=>{await metaGate;await r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:{code:'SYNTHETIC_FAILURE'}})});});
 await page.locator('#upload-slots-button').evaluate(el=>el.click());
 assert.equal(await page.locator('#design-upload-prompt .dup-slot:enabled').count(),0);checks.push('uploads-disabled-while-metadata-pending');
 releaseManifest();await page.getByText('Unable to check files. Close and reopen this panel to retry.',{exact:true}).waitFor();
 assert.equal(await page.locator('#design-upload-prompt .dup-slot:enabled').count(),0);checks.push('metadata-failure-does-not-advertise-empty-slots');
 await page.unroute('**/files/manifest');await page.locator('#upload-slots-button').evaluate(el=>el.click());await page.locator('#upload-slots-button').evaluate(el=>el.click());
 await page.waitForFunction(()=>document.querySelectorAll('#design-upload-prompt .dup-slot:enabled').length===3);checks.push('reopen-retries-metadata-successfully');
 assert.equal(report.productionCalls,0);assert.deepEqual(errors,[]);assert.deepEqual(warnings,[]);
 report.finalViewerStages=await page.evaluate(()=>window.viewerLoadTimings);
 }catch(e){report.errors.push({name:e.name,message:e.message.slice(0,300)});process.exitCode=1;}
 finally{release();await ctx.close();await browser.close();await new Promise(r=>server.close(r));Object.assign(report,{checks,pageErrors:errors,heatmapWarnings:warnings,finishedUtc:new Date().toISOString()});save();console.log(JSON.stringify({checks,errors:report.errors,pageErrors:errors,heatmapWarnings:warnings,productionCalls:report.productionCalls},null,2));}
})();
