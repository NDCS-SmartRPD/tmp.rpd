import {apiPost,callerIdentity,API_BASE,getLoggedInUser} from '../shared/api.js';

document.querySelectorAll('[data-whatsapp-workflow]').forEach(trigger=>{
 trigger.addEventListener('click',async()=>{
 const caseIntID=Number(window.selectedCaseId);
 if(!Number.isSafeInteger(caseIntID)||caseIntID<1) return;
 const el=(tag,text)=>{const node=document.createElement(tag);node.textContent=text||'';return node;};
 const dialog=el('dialog');dialog.setAttribute('aria-label','Case handovers and status');
 const heading=el('h2',`Case ${caseIntID}: handovers and status`);
 const content=el('div'),message=el('p');message.setAttribute('role','status');
 const close=el('button','Close');close.type='button';close.addEventListener('click',()=>dialog.close());
 dialog.append(heading,content,message,close);document.body.append(dialog);dialog.showModal();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 function action(label,build) {
  const button=el('button',label),operation=crypto.randomUUID();button.type='button';
  button.addEventListener('click',async()=>{
   button.disabled=true;
   try {await apiPost('whatsapp/workflow/command',{operation,command:build()});await render();message.textContent='Saved.';}
   catch {message.textContent='Could not save. Permissions or case state may have changed; refresh before retrying.';button.disabled=false;}
  });return button;
 }
 async function render() {
  const data=await apiPost('whatsapp/workflow/get',{caseIntID});
  const response=await fetch(`${API_BASE}/role/all/get`,{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify([callerIdentity({caseIntID}),{case_int_id:caseIntID}])});
  if(!response.ok) throw Error('roles');
  const users=await response.json();content.replaceChildren();
  content.append(el('p',`Current status: ${data.status.replace(/_/g,' ')}`));
  const next=data.statuses[data.statuses.indexOf(data.status)+1];
  if(next&&!next.endsWith('_approved')) content.append(action(`Advance to ${next.replace(/_/g,' ')}`,()=>({action:'status',caseIntID,status:next,expectedStatus:data.status})));
  else if(next) content.append(el('p','Complete clinical approval in the existing design review workflow.'));
  const recipient=el('select');recipient.setAttribute('aria-label','Handover recipient');
  for(const user of users) {
   if(user.uuid===getLoggedInUser()?.uuid||!['owner','coowner','user'].includes(user.role)) continue;
   const option=el('option',user.username);option.value=user.uuid;recipient.append(option);
  }
  const task=el('select');task.setAttribute('aria-label','Handover task');
  for(const name of ['design','fabrication','review','delivery']) {const option=el('option',name);option.value=name;task.append(option);}
  const send=action('Request handover',()=>({action:'handover',caseIntID,recipientUuid:recipient.value,task:task.value}));
  send.disabled=!recipient.options.length;
  content.append(el('p','The sender remains responsible for this task until the recipient explicitly accepts. Case ownership does not change.'),recipient,task,send);
  for(const item of data.handovers) {
   const row=el('p',`${item.task}: ${item.state} · ${item.id} `);
   if(item.state==='requested') {
    if(item.recipient_uuid===getLoggedInUser()?.uuid) for(const verb of ['accept','decline']) row.append(action(verb,()=>({action:verb,id:item.id})));
    if(item.sender_uuid===getLoggedInUser()?.uuid) row.append(action('Cancel',()=>({action:'cancel',id:item.id})));
   }content.append(row);
  }
 }
 try {await render();}catch {message.textContent='Workflow unavailable. Check deployment or your case access.';}
 });
});
