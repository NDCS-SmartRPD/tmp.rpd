/** @jest-environment jsdom */
import { requestCaseAccess } from '../src/js/shared/caseAccess.js';

beforeEach(() => {
  localStorage.clear();
  AbortSignal.timeout = () => new AbortController().signal;
});
test('ordinary links require login before any case request', async () => {
  const send = jest.fn();
  expect(await requestCaseAccess(42, null, send)).toEqual({ state: 'login' });
  expect(send).not.toHaveBeenCalled();
});
test('a token permits guest validation without an account', async () => {
  const send = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ principalType: 'share', role: 'guest', expiresAt: '2030-01-01T00:00:00Z' }) });
  expect((await requestCaseAccess(42, 'opaque', send)).state).toBe('allowed');
  expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer opaque');
});
test.each([[401, 'login'], [403, 'denied'], [404, 'unavailable'], [500, 'error']])('account response %s becomes %s', async (status, state) => {
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'owner' }));
  const send = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) });
  expect((await requestCaseAccess(42, null, send)).state).toBe(state);
});
test('an invalid share link never silently retries using the owner account', async () => {
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'owner' }));
  const send = jest.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) });
  expect((await requestCaseAccess(42, 'expired', send)).state).toBe('expired');
  expect(send).toHaveBeenCalledTimes(1);
});
test('network failures fail closed without classifying the user as unauthorized', async () => {
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'owner' }));
  expect((await requestCaseAccess(42, null, async () => { throw new Error('offline'); })).state).toBe('error');
});
