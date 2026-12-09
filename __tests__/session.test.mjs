/** @jest-environment jsdom */
import { logoutSession } from '../src/js/shared/session.js';
import { uploadWithProgress } from '../src/js/shared/api.js';

beforeEach(() => {
  sessionStorage.clear();
  delete window.__caseAccess;
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'synthetic-user' }));
  AbortSignal.timeout = () => new AbortController().signal;
});
test('logout clears local identity immediately and revokes the original server session', async () => {
  const notification = jest.fn();
  window.addEventListener('smartrpd:logout', notification, { once: true });
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
  expect(await logoutSession()).toBe(true);
  expect(localStorage.getItem('loggedInUser')).toBeNull();
  expect(notification).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetch.mock.calls[0][1].body)[0].uuid).toBe('synthetic-user');
  expect(fetch.mock.calls[0][0]).toMatch(/\/user\/logout$/);
});
test('offline logout still removes the local identity and reports unconfirmed server logout', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  expect(await logoutSession()).toBe(false);
  expect(localStorage.getItem('loggedInUser')).toBeNull();
  expect(JSON.parse(sessionStorage.getItem('appToastFlash')).type).toBe('warning');
});
test('guest and lost-access sessions cannot start uploads', async () => {
  window.__caseAccess = { principalType: 'share', state: 'allowed' };
  await expect(uploadWithProgress('/stl', '{}')).rejects.toThrow('not allowed');
  window.__caseAccess = { principalType: 'user', state: 'blocked' };
  await expect(uploadWithProgress('/stl', '{}')).rejects.toThrow('not allowed');
});
test('an outstanding upload is aborted when case access is lost', async () => {
  const original = window.XMLHttpRequest;
  const xhr = { upload: {}, open() {}, setRequestHeader() {}, send() {}, abort() { this.onabort(); } };
  window.XMLHttpRequest = jest.fn(() => xhr);
  try {
    const pending = uploadWithProgress('/stl', '{}');
    window.dispatchEvent(new Event('smartrpd:case-access-lost'));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  } finally { window.XMLHttpRequest = original; }
});
