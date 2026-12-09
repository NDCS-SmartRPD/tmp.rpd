import { apiPost } from './api.js';
import { requestCaseAccess } from './caseAccess.js';
import { createSharedThreeDViewerUrl, getCreatedShareLink, forgetCreatedShareLink } from './caseLinks.js';
import { toast } from './toast.js';

export async function openGuestLinks(caseIntID) {
  if (!caseIntID) return;
  const existing = document.querySelector('.guest-links-dialog');
  if (existing) { existing.focus(); return; }
  const access = await requestCaseAccess(caseIntID);
  if (!['owner', 'coowner', 'admin'].includes(access.role)) {
    toast.warning('Only the owner and co-owners can manage guest links.');
    return;
  }
  if (document.querySelector('.guest-links-dialog')) return;
  const trigger = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'guest-links-dialog';
  dialog.setAttribute('aria-labelledby', 'guestLinksTitle');
  dialog.setAttribute('aria-describedby', 'guestLinksDescription');
  dialog.innerHTML = `
    <header class="gl-header">
      <span class="gl-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m10 13 4-4m-6 6-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 7a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="translate(1 1) scale(.9)"/></svg></span>
      <div><h2 id="guestLinksTitle">Guest links</h2><p id="guestLinksDescription">Share a read-only view of this case in 3D.</p></div>
      <button type="button" class="gl-close" data-close aria-label="Close guest links">&times;</button>
    </header>
    <div class="gl-body">
      <section class="gl-link-card" aria-label="Your guest link">
        <div class="gl-card-heading"><h3>Your guest link</h3><span class="gl-badge" data-badge>Checking…</span></div>
        <p class="gl-expiry" data-status aria-live="polite">Checking your link status…</p>
        <div class="gl-url" data-url-row hidden><label for="guestLinkUrl">Share this link</label><input id="guestLinkUrl" aria-label="Guest link URL" readonly spellcheck="false" /></div>
        <p class="gl-note" data-note></p>
        <div class="gl-link-actions"><button type="button" class="gl-button gl-primary" data-main disabled>Create guest link</button><button type="button" class="gl-button gl-secondary" data-replace hidden>Replace link</button></div>
        <p class="gl-caption">Anyone with the link can view this case. Guests cannot edit it.</p>
      </section>
      <section class="gl-management" data-management hidden>
        <h3>Manage access</h3>
        <div class="gl-access-row" data-own-row hidden><div><h4>Your link</h4><p>Stop access through the link you created.</p></div><button type="button" class="gl-button gl-danger" data-own>Revoke my link</button></div>
        <div class="gl-access-row" data-all-row hidden><div><h4>All guest links</h4><p>Includes links created by your co-owners.</p></div><button type="button" class="gl-button gl-danger" data-all>Revoke all guest links</button></div>
        <div class="gl-confirm" data-confirm hidden><h4>Revoke all guest links for this case?</h4><p>Existing links will stop working for everyone.</p><div><button type="button" class="gl-button gl-secondary" data-cancel-all>Cancel</button><button type="button" class="gl-button gl-danger-solid" data-confirm-all>Confirm revoke all</button></div></div>
      </section>
      <p class="gl-feedback" data-feedback role="status" aria-live="polite"></p>
      <button type="button" class="gl-button gl-secondary" data-retry hidden>Try again</button>
    </div>
    <footer class="gl-footer"><span>Guest links expire after seven days.</span><button type="button" class="gl-button gl-secondary" data-done>Done</button></footer>`;
  const el = name => dialog.querySelector(`[data-${name}]`);
  let info = null;
  let url = null;
  let busy = false;
  const canRevokeAll = access.role === 'owner' || access.role === 'admin';
  function render() {
    const active = Boolean(info?.isActive);
    el('badge').textContent = active ? 'Active' : info ? 'No active link' : 'Checking…';
    el('badge').classList.toggle('is-active', active);
    el('status').textContent = active
      ? `Expires ${new Date(info.expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
      : info ? 'You have no active guest link for this case.' : 'Checking your link status…';
    el('url-row').hidden = !url;
    if (dialog.querySelector('input').value !== (url || '')) dialog.querySelector('input').value = url || '';
    el('note').textContent = !info ? '' : url
      ? 'Copy this link again without changing it. Replacing it stops your previous link from working.'
      : active ? 'This tab doesn’t have the original URL. Create a replacement to copy it here. Only your previous link will stop working.'
      : 'Create a link that works for seven days. Your co-owners’ links stay unchanged.';
    el('main').textContent = url ? 'Copy link' : active ? 'Create replacement' : 'Create guest link';
    el('main').disabled = busy || !info;
    el('replace').hidden = !url;
    el('replace').disabled = busy;
    el('own-row').hidden = !active;
    el('all-row').hidden = !canRevokeAll;
    el('management').hidden = !active && !canRevokeAll;
    for (const name of ['own', 'all', 'confirm-all', 'cancel-all', 'retry']) el(name).disabled = busy || !info && name !== 'retry';
    dialog.setAttribute('aria-busy', String(busy));
  }
  async function update() {
    const next = await apiPost('/case/share/status', { caseIntID });
    let saved = next.isActive ? getCreatedShareLink(caseIntID) : null;
    if (saved) {
      const verified = await requestCaseAccess(caseIntID, saved.token);
      if (verified.state === 'error') throw new Error('Unable to verify saved link');
      if (verified.state !== 'allowed' || verified.principalType !== 'share') {
        forgetCreatedShareLink(caseIntID);
        saved = null;
      }
    }
    if (!next.isActive) forgetCreatedShareLink(caseIntID);
    info = next;
    url = saved?.url || null;
    el('retry').hidden = true;
  }
  async function run(action, success = '', failure = 'We couldn’t update guest links. Please try again.') {
    if (busy) return;
    busy = true;
    el('feedback').textContent = '';
    render();
    try {
      await action();
      el('feedback').setAttribute('role', 'status');
      el('feedback').textContent = success;
    } catch {
      el('feedback').setAttribute('role', 'alert');
      el('feedback').textContent = failure;
      el('retry').hidden = false;
    } finally { busy = false; render(); }
  }
  const create = () => run(async () => {
    await createSharedThreeDViewerUrl(caseIntID);
    await update();
  }, 'Your link is ready. Use Copy link to share it.');
  el('main').onclick = () => {
    if (!url) { void create(); return; }
    void run(async () => {
      try { await navigator.clipboard.writeText(url); }
      catch {
        dialog.querySelector('input').focus();
        dialog.querySelector('input').select();
        throw new Error('Clipboard unavailable');
      }
    }, 'Link copied. Its expiry stays the same.', 'Automatic copying is unavailable. The link is selected; use your browser’s Copy action.');
  };
  el('replace').onclick = create;
  el('own').onclick = () => run(async () => {
    await apiPost('/case/share/revoke', { caseIntID });
    forgetCreatedShareLink(caseIntID);
    await update();
  }, 'Your guest link was revoked.');
  el('all').onclick = () => { el('confirm').hidden = false; el('confirm-all').focus(); };
  el('cancel-all').onclick = () => { el('confirm').hidden = true; el('all').focus(); };
  el('confirm-all').onclick = () => run(async () => {
    await apiPost('/case/share/revoke-all', { caseIntID });
    forgetCreatedShareLink(caseIntID);
    el('confirm').hidden = true;
    await update();
  }, 'All guest links for this case were revoked.');
  el('retry').onclick = () => run(update);
  el('close').onclick = el('done').onclick = () => dialog.close();
  dialog.querySelector('input').onclick = event => event.target.select();
  dialog.addEventListener('click', event => {
    const box = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) dialog.close();
  });
  dialog.addEventListener('close', () => { dialog.remove(); if (trigger?.isConnected) trigger.focus(); }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  await run(update);
}
