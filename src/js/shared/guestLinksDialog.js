import { apiPost } from './api.js';
import { requestCaseAccess } from './caseAccess.js';
import { createSharedThreeDViewerUrl, getCreatedShareLink, forgetCreatedShareLink } from './caseLinks.js';
import { createQrCanvas, downloadCanvas } from './qrCode.js';
import { toast } from './toast.js';

// The QR code enlarged, styled like the case photo preview. A dialog of its own
// because only another modal dialog can sit above the popup's.
function openQrPreview(canvas) {
  const preview = document.createElement('dialog');
  preview.className = 'thumb-preview-overlay gl-qr-preview';
  preview.setAttribute('aria-label', 'QR code preview');
  preview.innerHTML = `
    <button type="button" class="thumb-preview-close" aria-label="Close preview">&times;</button>
    <img class="thumb-preview-img" alt="QR code for your guest link" />`;
  preview.querySelector('img').src = canvas.toDataURL('image/png');
  preview.onclick = () => preview.close();
  preview.addEventListener('close', () => preview.remove(), { once: true });
  document.body.append(preview);
  preview.showModal();
}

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
        <div class="gl-share" data-share hidden>
          <button type="button" class="gl-qr" data-qr aria-label="Enlarge QR code" title="Enlarge QR code"></button>
          <div class="gl-share-link">
            <div class="gl-url"><label for="guestLinkUrl">Share this link</label><input id="guestLinkUrl" aria-label="Guest link URL" readonly spellcheck="false" /></div>
            <div class="gl-share-actions">
              <button type="button" class="gl-button gl-primary" data-copy aria-label="Copy link" title="Copy link"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy</button>
              <button type="button" class="gl-button gl-secondary" data-download aria-label="Download QR code" title="Download QR code"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 21h16"/></svg>Download</button>
              <button type="button" class="gl-button gl-secondary" data-refresh aria-label="Refresh link" title="Create a new link and stop the previous one"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3v6h-6M3 21v-6h6"/><path d="M20 9a8.5 8.5 0 0 0-15-3.5M4 15a8.5 8.5 0 0 0 15 3.5"/></svg>Refresh</button>
            </div>
          </div>
        </div>
        <p class="gl-note" data-note></p>
        <div class="gl-link-actions" data-create-row><button type="button" class="gl-button gl-primary" data-create disabled>Create guest link</button></div>
        <p class="gl-caption">Anyone with the link or QR code can view this case. Guests cannot edit it.</p>
      </section>
      <details class="gl-management" data-management hidden>
        <summary><h3>Manage access</h3><svg class="gl-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
        <div class="gl-access-row" data-own-row hidden><div><h4>Your link</h4><p>Stop access through the link you created.</p></div><button type="button" class="gl-button gl-danger" data-own>Revoke my link</button></div>
        <div class="gl-access-row" data-all-row hidden><div><h4>All guest links</h4><p>Includes links created by your co-owners.</p></div><button type="button" class="gl-button gl-danger" data-all>Revoke all guest links</button></div>
        <div class="gl-confirm" data-confirm hidden><h4>Revoke all guest links for this case?</h4><p>Existing links will stop working for everyone.</p><div><button type="button" class="gl-button gl-secondary" data-cancel-all>Cancel</button><button type="button" class="gl-button gl-danger-solid" data-confirm-all>Confirm revoke all</button></div></div>
      </details>
      <p class="gl-feedback" data-feedback role="status" aria-live="polite"></p>
      <button type="button" class="gl-button gl-secondary" data-retry hidden>Try again</button>
    </div>`;
  const el = name => dialog.querySelector(`[data-${name}]`);
  let info = null;
  let url = null;
  let qr = null;
  let busy = false;
  const canRevokeAll = access.role === 'owner' || access.role === 'admin';
  function render() {
    const active = Boolean(info?.isActive);
    el('badge').textContent = active ? 'Active' : info ? 'No active link' : 'Checking…';
    el('badge').classList.toggle('is-active', active);
    el('status').textContent = active
      ? `Expires ${new Date(info.expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
      : info ? 'You have no active guest link for this case.' : 'Checking your link status…';
    el('share').hidden = !url;
    const input = dialog.querySelector('input');
    if (input.value !== (url || '')) {
      input.value = url || '';
      qr = createQrCanvas(url);
      el('qr').replaceChildren(...(qr ? [qr] : []));
      el('qr').hidden = !qr;
    }
    el('note').textContent = !info ? '' : url
      ? 'Refresh creates a new link and QR code. Your previous ones stop working.'
      : active ? 'This tab doesn’t have the original URL. Create a replacement to get the link and QR code here. Only your previous link will stop working.'
      : 'Create a link that works for seven days. Your co-owners’ links stay unchanged.';
    el('create-row').hidden = Boolean(url);
    el('create').textContent = active ? 'Create replacement' : 'Create guest link';
    el('create').disabled = busy || !info;
    el('copy').disabled = el('refresh').disabled = busy;
    el('download').disabled = busy || !qr;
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
  const create = success => run(async () => {
    await createSharedThreeDViewerUrl(caseIntID);
    await update();
  }, success);
  el('create').onclick = () => create('Your link is ready to share.');
  el('refresh').onclick = () => create('Your new link is ready. The previous one no longer works.');
  el('copy').onclick = () => run(async () => {
    try { await navigator.clipboard.writeText(url); }
    catch {
      dialog.querySelector('input').focus();
      dialog.querySelector('input').select();
      throw new Error('Clipboard unavailable');
    }
  }, 'Link copied. Its expiry stays the same.', 'Automatic copying is unavailable. The link is selected; use your browser’s Copy action.');
  el('qr').onclick = () => openQrPreview(qr);
  el('download').onclick = () => downloadCanvas(qr, `case_${caseIntID}_guest_qr.png`);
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
  el('management').addEventListener('toggle', () => {
    // On a short screen the rows open below the fold; closing drops a half-made revoke-all.
    if (el('management').open) el('management').scrollIntoView({ block: 'nearest' });
    else el('confirm').hidden = true;
  });
  el('close').onclick = () => dialog.close();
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
