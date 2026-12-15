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
