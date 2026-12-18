/** @jest-environment jsdom */
import {jest} from '@jest/globals';

test('WhatsApp dialogs open and load the selected case inside the case menu', async()=>{
 document.body.innerHTML=`<div id="caseDropdown">
  <button data-whatsapp-notice><span>Association notice</span></button>
  <button data-whatsapp-workflow><span>Handovers and status</span></button>
 </div>`;
 document.getElementById('caseDropdown').addEventListener('click',event=>event.stopPropagation());
 window.selectedCaseId=42;
 Object.defineProperty(crypto,'randomUUID',{configurable:true,value:()=> 'operation-id'});
 localStorage.setItem('loggedInUser',JSON.stringify({uuid:'sender'}));
 HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
 global.fetch=jest.fn(async url=>({ok:true,json:async()=>String(url).endsWith('whatsapp/workflow/get')
  ? {status:'draft',statuses:['draft','2d_design_pending'],handovers:[]}
  : String(url).endsWith('whatsapp/notices/case')
   ? [{id:'failed-notice',recipientUuid:'receiver',state:'notified',delivery:'failed',errorCode:'131030',canResend:true}]
   : String(url).endsWith('whatsapp/notices/resend') ? {ok:true}
   : [{uuid:'receiver',username:'Clinician',role:'user'}]}));
 await import('../src/js/pages/whatsappCase.js');
 await import('../src/js/pages/whatsappWorkflow.js');
 document.querySelector('[data-whatsapp-notice] span').click();
 await new Promise(resolve=>setTimeout(resolve,0));
 let dialog=document.querySelector('dialog');
 expect(dialog.open).toBe(true);
 expect(dialog.querySelector('select').value).toBe('receiver');
 expect(JSON.parse(fetch.mock.calls[0][1].body)[1]).toEqual({case_int_id:42});
 const resend=[...dialog.querySelectorAll('button')].find(button=>button.textContent==='Resend WhatsApp notice');
 expect(resend.hidden).toBe(false);
 expect(dialog.textContent).toMatch(/test-recipient list/);
 resend.click();
 await new Promise(resolve=>setTimeout(resolve,0));
 expect(resend.hidden).toBe(true);
 expect(dialog.textContent).toMatch(/queued again/);
 const resendCall=fetch.mock.calls.find(([url])=>String(url).endsWith('whatsapp/notices/resend'));
 expect(JSON.parse(resendCall[1].body)[1]).toEqual({id:'failed-notice'});
 dialog.close();
 document.querySelector('[data-whatsapp-workflow] span').click();
 await new Promise(resolve=>setTimeout(resolve,0));
 dialog=document.querySelector('dialog');
 expect(dialog.open).toBe(true);
 expect(dialog.textContent).toContain('Current status: draft');
 expect(dialog.querySelector('[aria-label="Handover recipient"]').value).toBe('receiver');
 const workflowCall=fetch.mock.calls.find(([url])=>String(url).endsWith('whatsapp/workflow/get'));
 expect(JSON.parse(workflowCall[1].body)[1]).toEqual({caseIntID:42});
});
