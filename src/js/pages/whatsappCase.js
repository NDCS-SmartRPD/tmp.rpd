import { apiPost, callerIdentity } from '../shared/api.js';
import { API_BASE } from '../shared/api.js';

document.addEventListener('click',async event=>{
  const trigger=event.target.closest('[data-whatsapp-notice]');
  if(!trigger) return;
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
  const close=document.createElement('button');
  close.type='button';close.textContent='Close';close.addEventListener('click',()=>dialog.close());
  dialog.append(title,text,label,status,send,close);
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
  send.addEventListener('click',async()=>{
    send.disabled=true;
    try {
      await apiPost('whatsapp/notices/create',{caseIntID,recipientUuid:select.value});
      status.textContent='Notice recorded. Delivery requires the WhatsApp service to be enabled.';
    } catch {status.textContent='Notice could not be queued. Check service configuration, case ownership, and recipient connection.';send.disabled=false;}
  });
});
