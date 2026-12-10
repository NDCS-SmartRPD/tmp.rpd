import { openGuestLinks } from './guestLinksDialog.js';
import { requestCaseAccess } from './caseAccess.js';
import { toast } from './toast.js';

const managers = new Set(['owner', 'coowner', 'admin']);

// The chevron beside the copy button, and the Manage guest links entry under it.
export function initGuestLinkMenu() {
  const toggle = document.getElementById('guestLinkMenuBtn');
  const menu = document.getElementById('guestLinkMenu');
  if (!toggle || !menu) return;
  const isOpen = () => !menu.classList.contains('hidden');
  const setOpen = open => {
    menu.classList.toggle('hidden', !open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  // Capture phase: the case actions menu stops its clicks from bubbling here.
  document.addEventListener('click', event => {
    if (!toggle.contains(event.target) && !menu.contains(event.target)) setOpen(false);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
  document.getElementById('manageGuestLinksBtn')?.addEventListener('click', () => {
    setOpen(false);
    // The dialog hands focus back to whatever had it, and this entry is now hidden.
    toggle.focus();
    if (!window.selectedCaseId) {
      toast.warning('Please select a case first.');
      return;
    }
    void openGuestLinks(Number(window.selectedCaseId));
  });
}

export async function refreshCaseShareControls(caseIntID) {
  const controls = ['copy3dLinkBtn', 'guestLinkMenuBtn', 'manageGuestLinksBtn'].map(id => document.getElementById(id)).filter(Boolean);
  if (!controls.length) return;
  controls.forEach(control => { control.disabled = true; });
  const access = await requestCaseAccess(Number(caseIntID));
  if (Number(window.selectedCaseId) !== Number(caseIntID)) return;
  controls.forEach(control => { control.disabled = !managers.has(access.role); });
}
