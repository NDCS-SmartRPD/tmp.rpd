import { API_BASE, MACHINE_ID, getLoggedInUser } from './api.js';
import { getAppBasePath } from './pageContext.js';
import { lol } from './crypt.js';
import { readShareToken, clearShareToken } from './shareSession.js';

export async function requestCaseAccess(caseIntID, token = null, send = fetch) {
  const uuid = getLoggedInUser()?.uuid;
  if (!token && !uuid) return { state: 'login' };
  try {
    const response = await send(`${API_BASE}/case/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify([{ machine_id: MACHINE_ID, uuid: token ? undefined : uuid, caseIntID }]),
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok) return { state: 'allowed', ...await response.json() };
    if (response.status === 401) return { state: token ? 'expired' : 'login' };
    if (response.status === 403) return { state: 'denied' };
    if (response.status === 404) return { state: 'unavailable' };
    return { state: 'error' };
  } catch { return { state: 'error' }; }
}

function caseList() {
  window.location.assign(`${getAppBasePath()}/src/pages/case_list.html`);
}

function signIn() {
  clearShareToken();
  // Share fragments must not return after an account-based login.
  sessionStorage.setItem('postLoginRedirect', `${location.origin}${location.pathname}${location.search}`);
  window.location.assign(`${getAppBasePath()}/index.html`);
}

function accessDialog(state) {
  const messages = {
    login: ['Sign in to continue', 'Log in to access this case. Your case permissions will be checked after login.', 'Login'],
    expired: ['Guest link unavailable', 'This guest link has expired, was replaced, or was revoked. Sign in to use your case access.', 'Sign in'],
    denied: ['Access denied', 'This case has not been shared with you.', 'Return to case list'],
    unavailable: ['Case unavailable', 'This case is unavailable or has been deleted.', 'Return to case list'],
    error: ['Unable to check access', 'Please check your connection and try again.', 'Try again'],
  };
  const [title, message, action] = messages[state];
  const dialog = document.createElement('dialog');
  dialog.className = 'case-access-dialog';
  dialog.setAttribute('aria-labelledby', 'caseAccessTitle');
  dialog.setAttribute('aria-describedby', 'caseAccessMessage');
  dialog.innerHTML = '<h2 id="caseAccessTitle"></h2><p id="caseAccessMessage"></p><div><button type="button" data-secondary>Return to case list</button><button type="button" data-primary autofocus></button></div>';
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('p').textContent = message;
  dialog.querySelector('[data-primary]').textContent = action;
  const secondary = dialog.querySelector('[data-secondary]');
  secondary.hidden = state === 'denied' || state === 'unavailable';
  secondary.onclick = caseList;
  dialog.addEventListener('cancel', event => { event.preventDefault(); caseList(); });
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('[data-primary]').onclick = () => {
    if (state === 'login' || state === 'expired') signIn();
    else if (state === 'error') window.location.reload();
    else caseList();
  };
}

function installStyles() {
  if (document.getElementById('caseAccessStyles')) return;
  const style = document.createElement('style');
  style.id = 'caseAccessStyles';
  style.textContent = `
    .case-access-dialog { box-sizing:border-box; max-width:440px; width:calc(100% - 32px); padding:28px; border:0; border-radius:14px; color:#17212b; background:#fff; font:15px/1.5 system-ui,sans-serif; box-shadow:0 20px 60px #0005; }
    .case-access-dialog::backdrop { background:#0b1220f5; }
    .case-access-dialog h2 { margin:0 0 12px; font-size:22px; }
    .case-access-dialog p { margin:0 0 24px; }
    .case-access-dialog>div { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:10px; }
    .case-access-dialog button { border:1px solid #637080; border-radius:8px; padding:10px 16px; cursor:pointer; font:inherit; background:#fff; color:#17212b; }
    .case-access-dialog [data-primary] { background:#087864; border-color:#087864; color:#fff; }
    .case-access-banner { position:fixed; top:8px; left:50%; transform:translateX(-50%); z-index:10000; max-width:calc(100% - 32px); padding:7px 14px; border-radius:8px; background:#e3f4ef; color:#12483d; font:13px/1.4 system-ui,sans-serif; box-shadow:0 2px 8px #0002; text-align:center; }
  `;
  document.head.append(style);
}

// This runs before importing any page modules or requesting any case data.
export async function authorizeCasePage(viewer = false) {
  installStyles();
  let caseIntID;
  try { caseIntID = lol(new URLSearchParams(location.search).get('id')); } catch { /* invalid URL */ }
  if (!Number.isSafeInteger(caseIntID) || caseIntID <= 0) {
    void accessDialog('unavailable');
    return null;
  }
  const token = viewer ? readShareToken() : null;
  const uuid = getLoggedInUser()?.uuid;
  const send = window.fetch.bind(window);
  const result = await requestCaseAccess(caseIntID, token, send);
  if (!token && getLoggedInUser()?.uuid !== uuid) {
    window.location.reload();
    return null;
  }
  if (result.state !== 'allowed') {
    if (result.state === 'login') localStorage.removeItem('loggedInUser');
    void accessDialog(result.state);
    return null;
  }
  window.__caseAccess = result;
  let blocked = false;
  let checking = null;
  function block(state) {
    if (blocked) return;
    blocked = true;
    window.__caseAccess = { ...result, state: 'blocked' };
    window.dispatchEvent(new Event('smartrpd:case-access-lost'));
    clearInterval(timer);
    // Hide loaded case data as soon as account/link access is lost.
    for (const child of document.body.children) child.style.visibility = 'hidden';
    if (state === 'login' && getLoggedInUser()?.uuid === uuid) localStorage.removeItem('loggedInUser');
    void accessDialog(state);
  }
  async function recheck() {
    if (blocked) return;
    if (!checking) checking = requestCaseAccess(caseIntID, token, send).then(next => {
      if (next.state !== 'allowed') block(next.state);
    }).finally(() => { checking = null; });
    return checking;
  }
  function identityChanged() {
    if (!token && getLoggedInUser()?.uuid !== uuid) block('login');
  }
  window.addEventListener('storage', event => { if (event.key === 'loggedInUser' || event.key === null) identityChanged(); });
  window.addEventListener('smartrpd:logout', identityChanged);
  window.addEventListener('focus', () => { identityChanged(); void recheck(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { identityChanged(); void recheck(); } });
  const timer = setInterval(recheck, 60000);
  // Reject new case calls immediately after logout, including requests from
  // feature modules that retained their original caller identity.
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    const api = new URL(API_BASE, location.href);
    const protectedRequest = url.origin === api.origin && url.pathname.startsWith(`${api.pathname}/`) &&
      !url.pathname.endsWith('/user/logout');
    if (!protectedRequest) return send(input, options);
    identityChanged();
    if (blocked) throw new Error('Case access is no longer available');
    if (token) {
      const headers = new Headers(options?.headers || (input instanceof Request ? input.headers : undefined));
      headers.set('Authorization', `Bearer ${token}`);
      options = { ...options, headers };
    }
    const response = await send(input, options);
    if (response.status === 401 || response.status === 403) await recheck();
    if (blocked) throw new Error('Case access is no longer available');
    return response;
  };
  if (token) {
    const banner = document.createElement('div');
    banner.className = 'case-access-banner';
    banner.setAttribute('role', 'status');
    banner.textContent = `Read-only guest link · expires ${new Date(result.expiresAt).toLocaleString()}`;
    document.body.append(banner);
    const remaining = Date.parse(result.expiresAt) - Date.now();
    setTimeout(() => block('expired'), Math.max(0, Math.min(remaining, 2147483647)));
  }
  return result;
}
