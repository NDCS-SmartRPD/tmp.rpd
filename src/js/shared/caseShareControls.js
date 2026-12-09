import { openGuestLinks } from './guestLinksDialog.js';
import { requestCaseAccess } from './caseAccess.js';

const managers = new Set(['owner', 'coowner', 'admin']);

export async function refreshCaseShareControls(caseIntID) {
  const row = document.getElementById('view3dLinkRow');
  if (!row) return;
  let button = document.getElementById('manageGuestLinksBtn');
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'manageGuestLinksBtn';
    button.className = 'cm-3d-copy-btn';
    button.title = 'Guest link status and revocation';
    button.setAttribute('aria-label', 'Manage guest links');
    button.innerHTML = '<i class="fa fa-link" aria-hidden="true"></i>';
    row.append(button);
    button.onclick = () => void openGuestLinks(Number(window.selectedCaseId));
  }
  const controls = ['copy3dLinkBtn', 'generateQrBtn', 'manageGuestLinksBtn'].map(id => document.getElementById(id)).filter(Boolean);
  controls.forEach(control => { control.disabled = true; });
  const access = await requestCaseAccess(Number(caseIntID));
  if (Number(window.selectedCaseId) !== Number(caseIntID)) return;
  controls.forEach(control => { control.disabled = !managers.has(access.role); });
}

