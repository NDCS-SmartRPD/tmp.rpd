const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('../node_modules/playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
  if(req.url==='/') {
    res.setHeader('Content-Type','text/html');
    return res.end('<main><h1>WhatsApp test</h1><div id="root"></div></main><script type="module">import {setupWhatsApp} from "/src/js/shared/whatsapp.js"; setupWhatsApp(document.getElementById("root"));</script>');
  }
  if(req.url==='/src/js/shared/api.js') {
    res.setHeader('Content-Type','application/javascript');
    return res.end(`export const API_BASE='/api'; export function callerIdentity(){return {uuid:'doctor'};} export function getLoggedInUser(){return {uuid:'doctor'};}
      export async function apiPost(path) {
        if(path.endsWith('workflow/get')) return {status:'draft',statuses:['draft','2d_design_pending'],handovers:[{id:'test-handover',task:'design',state:'requested',recipient_uuid:'doctor',sender_uuid:'lab'}]};
        return path.endsWith('notices') ? [{id:'test-notice',caseIntID:123,state:'notified',delivery:'sent'}] : {};
      }`);
  }
  if(req.url==='/workflow') {
    res.setHeader('Content-Type','text/html');
    return res.end('<button data-whatsapp-workflow>Workflow</button><script type="module">window.selectedCaseId=123;import "/src/js/pages/whatsappWorkflow.js";</script>');
  }
  if(req.url==='/src/js/pages/whatsappWorkflow.js') {
    res.setHeader('Content-Type','application/javascript');
    return res.end(fs.readFileSync(path.join(root,'src/js/pages/whatsappWorkflow.js')));
  }
  if(req.url==='/api/role/all/get') {res.setHeader('Content-Type','application/json');return res.end(JSON.stringify([{uuid:'lab',username:'Test lab',role:'coowner'}]));}
  if(req.url==='/src/js/shared/whatsapp.js') {
    res.setHeader('Content-Type','application/javascript');
    return res.end(fs.readFileSync(path.join(root,'src/js/shared/whatsapp.js')));
  }
  res.writeHead(404);res.end();
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({channel:'msedge',headless:true});
    const page=await browser.newPage();
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByRole('button',{name:'Reject association'}).waitFor();
    await page.getByRole('button',{name:'Connect WhatsApp',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Please agree'}).waitFor();
    await page.getByRole('button',{name:'Reject association'}).click();
    await page.goto(`http://127.0.0.1:${server.address().port}/workflow`);
    await page.getByRole('button',{name:'Workflow',exact:true}).click();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('button',{name:'accept',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Saved.'}).waitFor();
    await page.getByRole('button',{name:'Advance to 2d design pending'}).click();
    await page.getByRole('status').filter({hasText:'Saved.'}).waitFor();
    if(errors.length) throw Error(errors.join('\n'));
    console.log('Browser smoke passed: rendering, consent gating, rejection, handover acceptance and operational status controls; no page errors. Mock backend only.');
  } finally {if(browser) await browser.close();server.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
