import { API_BASE, MACHINE_ID, getLoggedInUser } from './api.js';
import { flashToast } from './toast.js';
import { clearCreatedShareLinks } from './caseLinks.js';

function unconfirmedLogout() {
  flashToast('Signed out in this browser. Server logout could not be confirmed.', 'warning');
  return false;
}

export async function logoutSession() {
  const uuid = getLoggedInUser()?.uuid;
  // Notify this tab and other tabs immediately, even when the network is down.
  localStorage.removeItem('loggedInUser');
  clearCreatedShareLinks();
  window.dispatchEvent(new Event('smartrpd:logout'));
  if (!uuid) return true;
  try {
    const res = await fetch(`${API_BASE}/user/logout`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ machine_id: MACHINE_ID, uuid }]),
      signal: AbortSignal.timeout(10000), keepalive: true,
    });
    return res.ok || res.status === 401 ? true : unconfirmedLogout();
  } catch { return unconfirmedLogout(); }
}
