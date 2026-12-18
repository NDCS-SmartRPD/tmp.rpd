import { apiPost,getLoggedInUser } from './api.js';
import {noticeDeliveryText} from './whatsappNotice.js';

const call = (action,payload) => apiPost(`whatsapp/${action}`,payload);
export async function setupWhatsApp(root) {
  if (!root) return;
  function el(tag,text) {
    const node=document.createElement(tag);
    if(text) node.textContent=text;
    return node;
  }
  const status=el('p','Checking WhatsApp availability…');
  status.setAttribute('role','status');
  const controls=el('div');
  const notices=el('div');
  root.replaceChildren(status,controls,notices);
  const button=(label,action) => {
    const node=el('button',label);
    node.type='button';
    node.className='up-card-action';
    node.addEventListener('click',async()=>{
      node.disabled=true;
      try { await action(); } catch { status.textContent='Could not complete this action. Refresh and try again.'; }
      finally { node.disabled=false; }
    });
    controls.append(node);
    return node;
  };
  async function refresh() {
    const account=await call('account');
    controls.replaceChildren();
    notices.replaceChildren();
    status.textContent=account.recipient && !account.revokedAt ? `Connected: ${account.recipient}` : 'WhatsApp is disconnected.';
    if(account.pendingRecipient && account.linkValid) {
      status.textContent=`Connection requested from ${account.pendingRecipient}. Confirm only if this is your WhatsApp account.`;
      button('Confirm this WhatsApp account',async()=>{
        await call('confirm',{recipient:account.pendingRecipient,consent:true});
        await refresh();
      });
    }
    const label=el('label');
    const consent=el('input');
    consent.type='checkbox';
    label.append(consent,document.createTextNode(' I agree to receive SmartRPD case notifications on WhatsApp. I can disconnect here or send STOP.'));
    controls.append(label);
    button('Connect WhatsApp',async()=>{
      if(!consent.checked) { status.textContent='Please agree to receive notifications first.'; return; }
      const result=await call('connect',{consent:true});
      const url=new URL(result.url);
      if(url.origin!=='https://wa.me') throw Error('Invalid connection URL');
      // Navigation follows the authenticated request; avoids popup blockers.
      window.location.assign(url.href);
    });
    button('Refresh connection',refresh);
    button('Disconnect WhatsApp',async()=>{await call('revoke');await refresh();});
    notices.append(el('p','Rejecting immediately removes your access to the case and notifies the lab contacts and administrators. Association notices do not approve treatment or transfer responsibility.'));
    for(const notice of await call('notices')) {
      const row=el('p',`Case ${notice.caseIntID}: ${notice.state==='rejected'?'Rejected': 'No objection recorded'} (${noticeDeliveryText(notice)}) `);
      if(notice.canResend && notice.state!=='rejected') {
        const resend=el('button','Resend WhatsApp notice');resend.type='button';
        resend.addEventListener('click',async()=>{
          resend.disabled=true;
          try {await call('notices/resend',{id:notice.id});await refresh();status.textContent='Notice queued again. Delivery normally takes about one minute.';}
          catch {status.textContent='Could not resend. Refresh and check case access, WhatsApp connection and delivery configuration.';resend.disabled=false;}
        });
        row.append(resend);
      }
      if(notice.state!=='rejected') {
        const reject=el('button','Reject association');
        reject.type='button';
        reject.addEventListener('click',async()=>{
          reject.disabled=true;
          try {await call('notices/reject',{id:notice.id});await refresh();}
          catch {status.textContent='Could not reject this association. Try again.';reject.disabled=false;}
        });
        row.append(reject);
      }
      notices.append(row);
    }
    const pending=await call('workflow/pending');
    if(Array.isArray(pending)&&pending.length) notices.append(el('h3','Pending handovers'));
    for(const item of Array.isArray(pending)?pending:[]) {
      const row=el('p',`Case ${item.case_int_id}: ${item.task} · ${item.id} `);
      const actions=item.recipient_uuid===getLoggedInUser()?.uuid?['accept','decline']:['cancel'];
      for(const action of actions) {
        const decision=el('button',action),operation=crypto.randomUUID();decision.type='button';
        decision.addEventListener('click',async()=>{
          decision.disabled=true;
          try {await call('workflow/command',{operation,command:{action,id:item.id}});await refresh();}
          catch {status.textContent='Handover could not be updated. Refresh to check its current state.';decision.disabled=false;}
        });row.append(decision);
      }notices.append(row);
    }
  }
  try {await refresh();}
  catch { status.textContent='WhatsApp is not available yet. Your administrator needs to configure the service.'; }
}
