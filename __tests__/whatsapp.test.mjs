/** @jest-environment jsdom */
jest.mock('../src/js/shared/api.js',()=>({apiPost:jest.fn()}));
import {apiPost} from '../src/js/shared/api.js';
import {setupWhatsApp} from '../src/js/shared/whatsapp.js';
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
beforeEach(()=>{document.body.innerHTML='<div id="root"></div>';apiPost.mockReset();});
test('unconfigured backend leaves profile usable with a clear unavailable state',async()=>{
  apiPost.mockRejectedValue(new Error('503'));
  await setupWhatsApp(document.getElementById('root'));
  expect(document.querySelector('[role=status]').textContent).toMatch(/not available yet/);
});
test('connection cannot start without affirmative messaging consent',async()=>{
  apiPost.mockImplementation(path=>Promise.resolve(path==='whatsapp/notices'?[]:{}));
  await setupWhatsApp(document.getElementById('root'));
  [...document.querySelectorAll('button')].find(b=>b.textContent==='Connect WhatsApp').click();
  await flush();
  expect(apiPost).not.toHaveBeenCalledWith('whatsapp/connect',expect.anything());
  expect(document.querySelector('[role=status]').textContent).toMatch(/agree/);
});
test('reject requires an explicit click and sends the notice ID',async()=>{
  apiPost.mockImplementation(path=>Promise.resolve(path==='whatsapp/notices'?[{id:'notice',caseIntID:5,state:'notified',delivery:'sent'}]:{}));
  await setupWhatsApp(document.getElementById('root'));
  expect(apiPost).not.toHaveBeenCalledWith('whatsapp/notices/reject',expect.anything());
  [...document.querySelectorAll('button')].find(b=>b.textContent==='Reject association').click();
  await flush();
  expect(apiPost).toHaveBeenCalledWith('whatsapp/notices/reject',{id:'notice'});
});

test('failed notice offers resend and queues only after a click',async()=>{
  let retried=false;
  apiPost.mockImplementation((path)=>{
    if(path==='whatsapp/notices/resend') {retried=true;return Promise.resolve({ok:true});}
    return Promise.resolve(path==='whatsapp/notices'?[{id:'failed-notice',caseIntID:5,state:'notified',delivery:retried?'queued':'failed',errorCode:'131030',canResend:!retried}]:{});
  });
  await setupWhatsApp(document.getElementById('root'));
  expect(document.body.textContent).toMatch(/test-recipient list/);
  expect(apiPost).not.toHaveBeenCalledWith('whatsapp/notices/resend',expect.anything());
  [...document.querySelectorAll('button')].find(b=>b.textContent==='Resend WhatsApp notice').click();
  await flush();
  expect(apiPost).toHaveBeenCalledWith('whatsapp/notices/resend',{id:'failed-notice'});
  expect([...document.querySelectorAll('button')].some(b=>b.textContent==='Resend WhatsApp notice')).toBe(false);
  expect(document.querySelector('[role=status]').textContent).toMatch(/queued again/);
});

test('rejected or uncertain notices never offer resend',async()=>{
  apiPost.mockImplementation(path=>Promise.resolve(path==='whatsapp/notices'?[
    {id:'rejected',caseIntID:5,state:'rejected',delivery:'failed',canResend:true},
    {id:'unknown',caseIntID:6,state:'notified',delivery:'unknown',canResend:false}
  ]:{}));
  await setupWhatsApp(document.getElementById('root'));
  expect([...document.querySelectorAll('button')].some(b=>b.textContent==='Resend WhatsApp notice')).toBe(false);
});
