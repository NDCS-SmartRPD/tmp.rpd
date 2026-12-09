/** @jest-environment jsdom */
import { createSharedThreeDViewerUrl, getCreatedShareLink, forgetCreatedShareLink, clearCreatedShareLinks } from '../src/js/shared/caseLinks.js';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'owner' }));
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ token: 'original-token', expiresAt: '2099-01-01T00:00:00Z' }) });
});
test('a generated link can be retrieved without generating a replacement', async () => {
  const url = await createSharedThreeDViewerUrl(42);
  expect(getCreatedShareLink(42).url).toBe(url);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test('saved links are isolated by account and case', async () => {
  await createSharedThreeDViewerUrl(42);
  expect(getCreatedShareLink(43)).toBeNull();
  localStorage.setItem('loggedInUser', JSON.stringify({ uuid: 'coowner' }));
  expect(getCreatedShareLink(42)).toBeNull();
});
test('revoking one cached link leaves other cases intact', async () => {
  await createSharedThreeDViewerUrl(42);
  await createSharedThreeDViewerUrl(43);
  forgetCreatedShareLink(42);
  expect(getCreatedShareLink(42)).toBeNull();
  expect(getCreatedShareLink(43)).not.toBeNull();
  clearCreatedShareLinks();
  expect(getCreatedShareLink(43)).toBeNull();
});
test('expired or malformed saved values are never offered as existing links', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ token: 'old-token', expiresAt: '2000-01-01T00:00:00Z' }) });
  await createSharedThreeDViewerUrl(42);
  expect(getCreatedShareLink(42)).toBeNull();
  sessionStorage.setItem('smartrpd:createdGuestLinks', '{broken');
  expect(getCreatedShareLink(42)).toBeNull();
});
