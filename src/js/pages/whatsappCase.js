import { apiPost, callerIdentity } from '../shared/api.js';
import { API_BASE } from '../shared/api.js';
import {noticeDeliveryText} from '../shared/whatsappNotice.js';

document.querySelectorAll('[data-whatsapp-notice]').forEach(trigger=>{
 trigger.addEventListener('click',async()=>{
  const caseIntID=Number(window.selectedCaseId);
  if(!Number.isSafeInteger(caseIntID) || caseIntID<1) return;
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','Send WhatsApp association notice');
  const title=document.createElement('h2');
  title.textContent='WhatsApp association notice';
  const text=document.createElement('p');
  text.textContent='Choose an existing case collaborator. They must have connected WhatsApp in their profile. This notice does not transfer responsibility.';
  const label=document.createElement('label');
  label.textContent='Recipient ';
  const select=document.createElement('select');
  label.append(select);
  const status=document.createElement('p');
  status.setAttribute('role','status');
  const send=document.createElement('button');
  send.type='button';send.textContent='Queue notice';send.disabled=true;
  const resend=document.createElement('button');resend.type='button';resend.textContent='Resend WhatsApp notice';resend.hidden=true;
  let notices=[];
  function showDelivery() {
    const notice=notices.find(item=>item.recipientUuid===select.value);
    resend.hidden=!notice?.canResend || notice.state==='rejected';
    send.disabled=!select.options.length || Boolean(notice);
    status.textContent=notice ? noticeDeliveryText(notice) : '';
  }
  async function refreshNotices() {
    notices=await apiPost('whatsapp/notices/case',{caseIntID});showDelivery();
  }
  select.addEventListener('change',showDelivery);
  const close=document.createElement('button');
  close.type='button';close.textContent='Close';close.addEventListener('click',()=>dialog.close());
  dialog.append(title,text,label,status,send,resend,close);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
  try {
    const response=await fetch(`${API_BASE}/role/all/get`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify([callerIdentity({caseIntID}),{case_int_id:caseIntID}])});
    if(!response.ok) throw Error('roles');
    const users=await response.json();
    for(const user of users) {
      if(!['coowner','user'].includes(user.role)) continue;
      const option=document.createElement('option');
      option.value=user.uuid;option.textContent=user.username;select.append(option);
    }
    send.disabled=!select.options.length;
  } catch {status.textContent='Could not load case collaborators.';}
  try {await refreshNotices();} catch {status.textContent='Could not load delivery status. Case owner or co-owner access is required.';}
  resend.addEventListener('click',async()=>{
    const notice=notices.find(item=>item.recipientUuid===select.value);
    if(!notice?.canResend) return;
    resend.disabled=true;select.disabled=true;
    try {
      await apiPost('whatsapp/notices/resend',{id:notice.id});
      notice.canResend=false;notice.delivery='queued';showDelivery();
      status.textContent='Notice queued again. Delivery normally takes about one minute.';
    } catch {status.textContent='Could not resend. Refresh and check case access, recipient connection and delivery configuration.';}
    finally {resend.disabled=false;select.disabled=false;}
  });
  send.addEventListener('click',async()=>{
    send.disabled=true;
    try {
      await apiPost('whatsapp/notices/create',{caseIntID,recipientUuid:select.value});
      await refreshNotices();
      status.textContent+=' Delivery requires the WhatsApp service to be enabled.';
    } catch {status.textContent='Notice could not be queued. Check service configuration, case ownership, and recipient connection.';send.disabled=false;}
  });
 });
});
