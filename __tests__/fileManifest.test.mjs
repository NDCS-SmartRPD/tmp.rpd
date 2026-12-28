/** @jest-environment jsdom */
import { readFileManifest } from '../src/js/shared/fileManifest.js';
import { clearShareToken } from '../src/js/shared/shareSession.js';
const value = version => ({ schemaVersion: 1, version, slots: [1, 2, 3, 4].map(slotNumber => ({ slotNumber, occupied: slotNumber === 2 })) });
const reply = (status, data) => ({ status, ok: status === 200, headers: { get: () => null }, json: async () => data });
afterEach(() => { clearShareToken(); localStorage.clear(); jest.restoreAllMocks(); });
test('manifest revalidates versions and uses the current guarded fetch', async () => {
  globalThis.fetch = jest.fn().mockResolvedValueOnce(reply(200, value('v1'))).mockResolvedValueOnce(reply(200, value('v2')));
  expect((await readFileManifest(42)).version).toBe('v1');
  expect((await readFileManifest(42)).version).toBe('v2');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[0][1].body)[0].caseIntID).toBe(42);
});
test.each([401, 403, 500])('manifest %s does not fall back to full file downloads', async status => {
  globalThis.fetch = jest.fn().mockResolvedValue(reply(status, { error: { code: 'DENIED' } }));
  await expect(readFileManifest(42)).rejects.toMatchObject({ status });
  expect(fetch).toHaveBeenCalledTimes(1);
});
test('only an unsupported old route permits compatibility fallback', async () => {
  globalThis.fetch = jest.fn().mockResolvedValueOnce(reply(404, null)).mockResolvedValueOnce(reply(404, { error: { code: 'CASE_UNAVAILABLE' } }));
  expect(await readFileManifest(42)).toBeNull();
  await expect(readFileManifest(42)).rejects.toMatchObject({ status: 404 });
});
test('verified bearer credentials stay on the request and out of timing records', async () => {
  history.replaceState(null, '', '#share=private-fixture-token');
  globalThis.fetch = jest.fn().mockResolvedValue(reply(200, value('v1')));
  await readFileManifest(42);
  expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer private-fixture-token');
  expect(JSON.stringify(window.smartrpdPerformance)).not.toContain('private-fixture-token');
});

test('malformed slot metadata fails without permitting payload probes', async () => {
  globalThis.fetch = jest.fn().mockResolvedValue(reply(200, { ...value('v1'), slots: [1,1,2,3].map(slotNumber => ({ slotNumber })) }));
  await expect(readFileManifest(42)).rejects.toThrow('Invalid file manifest');
  expect(fetch).toHaveBeenCalledTimes(1);
});
