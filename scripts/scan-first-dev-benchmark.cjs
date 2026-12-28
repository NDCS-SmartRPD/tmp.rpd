// Dev-only A/B benchmark. Synthetic fixture only. No production API traffic.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {chromium}=require('playwright');
const f=JSON.parse(fs.readFileSync(process.env.SMART_RPD_SMOKE_FIXTURE,'utf8'));
assert.equal(f.apiOrigin,'https://api.smartrpdai.com');assert.match(f.accounts.owner.uuid,/^smoke_owner_/);
const api=f.apiOrigin+'/api/smartrpd',root=path.resolve(process.env.SMART_RPD_WEB_ROOT),out=process.env.SMART_RPD_BENCHMARK_REPORT;
const report={startedUtc:new Date().toISOString(),note:'Same dev API/case, sequential alternating frontend order, two synthetic jaws. Software WebGL, not mobile hardware or production concurrency.',requests:[],viewers:[],errors:[],productionCalls:0};
const save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2));
async function request(endpoint,payload,method='POST',label='manifest',size=0){
 const t=performance.now(),body=JSON.stringify([{machine_id:f.machineId,uuid:f.accounts.owner.uuid,caseIntID:f.caseId},...(payload?[payload]:[])]);
 const res=await fetch(api+endpoint,{method,headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(180000)});
 const h=performance.now(),text=await res.text(),b=performance.now(),value=JSON.parse(text),end=performance.now();
 report.requests.push({label,size,endpoint,status:res.status,headersMs:h-t,bodyMs:b-h,jsonMs:end-b,totalMs:end-t,bytes:Buffer.byteLength(text),serverTiming:res.headers.get('server-timing')});save();assert.equal(res.status,200);return value;
}
function syntheticStl(mib) {
  const side=Math.floor(Math.sqrt((mib*1024*1024-84)/100));
  const triangles=side*side*2, buffer=Buffer.alloc(84+triangles*50);
  buffer.write('SmartRPD synthetic performance heightfield; no patient data');buffer.writeUInt32LE(triangles,80);
  const point=(x,y)=>[80*x/side,60*y/side,8*Math.sin(x/side*7)*Math.cos(y/side*9)+Math.sin(x/side*31+y/side*23)];
  let offset=84;
  function triangle(a,b,c) {
    const u=b.map((v,i)=>v-a[i]),v=c.map((n,i)=>n-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const length=Math.hypot(...n)||1;n.forEach((x,i)=>buffer.writeFloatLE(x/length,offset+i*4));
    [a,b,c].forEach((p,j)=>p.forEach((x,i)=>buffer.writeFloatLE(x,offset+12+j*12+i*4)));
    offset+=50;
  }
  for(let x=0;x<side;x++) for(let y=0;y<side;y++) {
    const a=point(x,y),b=point(x+1,y),c=point(x,y+1),d=point(x+1,y+1);
    triangle(a,b,c);triangle(b,d,c);
  }
  return {buffer,triangles};
}

const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(e?'':b);});});
async function viewer(browser,label,size,rep,mobile=false){
 const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:900},isMobile:mobile,hasTouch:mobile});
 await ctx.addInitScript(({account,api})=>{window.SMARTRPD_API_BASE=api;localStorage.setItem('loggedInUser',JSON.stringify({uuid:account.uuid,username:account.username,isAdmin:0}));localStorage.setItem('smartrpd.tour.case_list.v1','1');window.__long=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__long.push({start:e.startTime,duration:e.duration}))).observe({type:'longtask',buffered:true});},{account:f.accounts.owner,api});
 await ctx.route('https://live.api.smartrpdai.com/**',r=>{report.productionCalls++;return r.abort();});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
 try{
 const web=label==='candidate'?'http://localhost:8089':'https://ndcs-smartrpd.github.io/tmp.rpd';
 await page.goto(web+'/index.html',{waitUntil:'domcontentloaded'});
 const id=await page.evaluate(async({web,id})=>(await import(web+'/src/js/shared/crypt.js')).lol(id),{web,id:f.caseId});
 const t=performance.now();await page.goto(web+'/src/pages/ThreeDViewer.html?id='+encodeURIComponent(id),{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.viewerLoadTimings?.some(x=>x.stage==='framework/denture mesh loading'),null,{timeout:180000});
 const entryMs=performance.now()-t;await page.evaluate(()=>{window.smartrpdPerformance=[];window.__long=[];});
 const start=performance.now();await page.locator('#center-load-button').evaluate(el=>el.click());
 await page.waitForFunction(stage=>window.viewerLoadTimings?.some(x=>x.stage===stage),label==='candidate'?'first scan frame':'case assets (on demand)',{timeout:180000});
 if(label!=='candidate')await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const firstScanMs=performance.now()-start;
 if(label==='candidate')await page.waitForFunction(()=>window.viewerLoadTimings?.some(x=>x.stage==='case heatmaps ready'),null,{timeout:180000});
 const allReadyMs=performance.now()-start;
 const data=await page.evaluate(()=>({timings:window.smartrpdPerformance,stages:window.viewerLoadTimings,longTasks:window.__long,heap:performance.memory?.usedJSHeapSize}));
 assert.ok(data.timings.some(x=>x.stage==='mesh.colors-and-clones'&&x.vertices>10000));assert.equal(errors.length,0);
 report.viewers.push({label,size,rep,mobileViewport:mobile,entryMs,firstScanMs,allReadyMs,...data,pageErrors:errors});save();console.log(JSON.stringify({progress:'viewer',label,size,rep,mobile,firstScanMs,allReadyMs}));
 }finally{await ctx.close();}
}
(async()=>{
 await new Promise(r=>server.listen(8089,'localhost',r));
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 report.browser=browser.version();
 try{
 const detail=await request('/case/get/'+f.caseId,null,'POST','fixture-marker');assert.match(detail.case_id,/^PERF_SMOKE_/);
 for(const size of [5,20]){
 const {buffer,triangles}=syntheticStl(size),data=buffer.toString('base64');
 console.log(JSON.stringify({progress:'upload',size,bytesPerJaw:buffer.length,triangles}));
 for(const type of ['upper_jaw','lower_jaw'])await request('/stl',{case_id:f.caseId,type,data,filename:`synthetic-${size}-${type}.stl`},'PUT','upload',size);
 for(let i=0;i<3;i++){const m=await request('/files/manifest',null,'POST','manifest',size);assert.equal(m.files.filter(x=>x.kind==='jaw').length,2);assert.ok(!JSON.stringify(m).includes('AAAAAA'));}
 for(let rep=1;rep<=2;rep++)for(const label of (rep%2?['baseline','candidate']:['candidate','baseline']))await viewer(browser,label,size,rep);
 if(size===5)for(const label of ['baseline','candidate'])await viewer(browser,label,size,3,true);
 }
 assert.equal(report.productionCalls,0);
 }catch(e){report.errors.push({name:e.name,message:e.message.slice(0,350)});process.exitCode=1;}
 finally{await browser.close();await new Promise(r=>server.close(r));report.finishedUtc=new Date().toISOString();save();console.log(JSON.stringify({finished:true,errors:report.errors,productionCalls:report.productionCalls}));}
})();
