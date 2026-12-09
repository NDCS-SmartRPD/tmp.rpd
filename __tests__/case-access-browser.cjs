// Isolated browser regression checks. Uses synthetic accounts and mocked API
// responses; never contacts the live API or uses a person's browser profile.
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const target = path.resolve(root, `.${decodeURIComponent(new URL(req.url, 'http://localhost').pathname)}`);
  if (!target.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(target, (err, bytes) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
    res.end(err ? '' : bytes);
  });
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  let checks = 0;
  try {
    async function scenario({ pageName, account = null, status = 200, token = false, role = 'owner' }) {
      const context = await browser.newContext({ viewport: pageName === '2DAnnotation.html' ? { width: 390, height: 844 } : { width: 1280, height: 720 } });
      const calls = [];
      let ownRevoked = false;
      let tokenValid = true;
      await context.addInitScript(user => {
        if (user) localStorage.setItem('loggedInUser', JSON.stringify(user));
      }, account);
      await context.route('**/*', async route => {
        const url = route.request().url();
        if (url.startsWith('https://live.api.smartrpdai.com/')) {
          const apiPath = new URL(url).pathname;
          calls.push({ path: apiPath, authorization: route.request().headers().authorization });
          if (apiPath.endsWith('/case/share/revoke') || apiPath.endsWith('/case/share/revoke-all')) ownRevoked = true;
          if (apiPath.endsWith('/case/share/replace')) ownRevoked = false;
          const isShare = Boolean(route.request().headers().authorization?.startsWith('Bearer '));
          const body = apiPath.endsWith('/case/share/status')
            ? { isActive: !ownRevoked, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() }
            : { token: 'synthetic-created-token', caseIntID: 42, principalType: isShare ? 'share' : 'user', role: isShare ? 'guest' : role, expiresAt: new Date(Date.now() + 7 * 86400000).toISOString() };
          const replyStatus = isShare && !tokenValid ? 401 : status;
          await route.fulfill({ status: replyStatus, contentType: 'application/json', body: JSON.stringify(replyStatus === 200
            ? body
            : { error: { code: status === 401 ? 'LOGIN_REQUIRED' : 'CASE_NOT_SHARED' } }) });
        } else if (/\/(dist\/bundle\.js|js\/2D\/2DAnnotation\.js)$/.test(url)) {
          await route.fulfill({ contentType: 'text/javascript', body: 'window.caseModuleLoaded = true;' });
        } else if (/\/js\/pages\/(viewerShell|versionHistory|caseActivity)\.js$/.test(url)) {
          await route.fulfill({ contentType: 'text/javascript', body: '' });
        } else if (url === `${origin}/index.html` || url.endsWith('/case_list.html')) {
          await route.fulfill({ contentType: 'text/html', body: '<link rel="stylesheet" href="/css/toast.css"><h1>Destination</h1><div id="view3dLinkRow"><button id="copy3dLinkBtn">Copy</button><button id="generateQrBtn">QR</button></div>' });
        } else if (!url.startsWith(origin)) await route.abort();
        else await route.continue();
      });
      const page = await context.newPage();
      // Generate the same URL id format using the project's implementation.
      await page.goto(`${origin}/index.html`);
      const id = await page.evaluate(async () => (await import('/src/js/shared/crypt.js')).lol(42));
      const destination = `${origin}/src/pages/${pageName}?id=${id}`;
      await page.goto(destination + (token ? '#share=synthetic-token' : ''));
      return { context, page, calls, destination, setStatus(value) { status = value; }, invalidateToken() { tokenValid = false; } };
    }
    for (const pageName of ['ThreeDViewer.html', '2DAnnotation.html']) {
      const s = await scenario({ pageName });
      await s.page.getByRole('heading', { name: 'Sign in to continue' }).waitFor();
      if (process.env.SMARTRPD_ACCESS_SCREENSHOTS) {
        fs.mkdirSync(path.join(root, '.access-work'), { recursive: true });
        await s.page.screenshot({ path: path.join(root, '.access-work', `${pageName}.png`) });
      }
      assert.equal(s.calls.length, 0);
      assert.equal(await s.page.evaluate(() => Boolean(window.caseModuleLoaded)), false);
      await s.page.getByRole('button', { name: 'Login', exact: true }).click();
      await s.page.waitForURL(`${origin}/index.html`);
      assert.equal(await s.page.evaluate(() => sessionStorage.getItem('postLoginRedirect')), s.destination);
      await s.context.close(); checks++;
      const denied = await scenario({ pageName, account: { uuid: 'unshared' }, status: 403 });
      await denied.page.getByRole('heading', { name: 'Access denied' }).waitFor();
      assert.equal(denied.calls.length, 1);
      assert.equal(await denied.page.evaluate(() => Boolean(window.caseModuleLoaded)), false);
      await denied.page.getByRole('button', { name: 'Return to case list', exact: true }).click();
      await denied.page.waitForURL('**/case_list.html');
      await denied.context.close(); checks++;
      const allowed = await scenario({ pageName, account: { uuid: 'coowner' }, role: 'coowner' });
      await allowed.page.waitForFunction(() => window.caseModuleLoaded);
      assert.equal(allowed.calls.length, 1);
      // Another tab signs out: the loaded tab must hide data and block requests.
      const other = await allowed.context.newPage();
      await other.goto(`${origin}/index.html`);
      await other.evaluate(() => localStorage.removeItem('loggedInUser'));
      await allowed.page.getByRole('heading', { name: 'Sign in to continue' }).waitFor();
      assert.equal(await allowed.page.evaluate(async () => {
        try { await fetch('https://live.api.smartrpdai.com/api/smartrpd/stl/get', { method: 'POST' }); return false; } catch { return true; }
      }), true);
      assert.equal(allowed.calls.length, 1);
      await allowed.context.close(); checks++;
      const expired = await scenario({ pageName, account: { uuid: 'expired' }, status: 401 });
      await expired.page.getByRole('heading', { name: 'Sign in to continue' }).waitFor();
      assert.equal(await expired.page.evaluate(() => Boolean(window.caseModuleLoaded)), false);
      await expired.context.close(); checks++;
    }
    const guest = await scenario({ pageName: 'ThreeDViewer.html', account: { uuid: 'owner' }, token: true });
    await guest.page.waitForFunction(() => window.caseModuleLoaded);
    await guest.page.getByRole('status').filter({ hasText: 'Read-only guest link' }).waitFor();
    assert.equal(new URL(guest.page.url()).hash, '');
    await guest.page.evaluate(() => fetch('https://live.api.smartrpdai.com/api/smartrpd/case/activity/design-save', { method: 'POST' }));
    assert.equal(guest.calls.at(-1).authorization, 'Bearer synthetic-token');
    await guest.page.evaluate(() => { localStorage.removeItem('loggedInUser'); window.dispatchEvent(new Event('smartrpd:logout')); });
    assert.equal(await guest.page.locator('dialog').count(), 0);
    guest.setStatus(401);
    await guest.page.evaluate(async () => {
      try { await fetch('https://live.api.smartrpdai.com/api/smartrpd/stl/get', { method: 'POST' }); } catch {}
    });
    await guest.page.getByRole('heading', { name: 'Guest link unavailable' }).waitFor();
    assert.equal(await guest.page.evaluate(() => window.__caseAccess.state), 'blocked');
    await guest.context.close(); checks++;
    const invalid = await scenario({ pageName: 'ThreeDViewer.html', token: true, status: 401 });
    await invalid.page.getByRole('heading', { name: 'Guest link unavailable' }).waitFor();
    assert.equal(await invalid.page.evaluate(() => Boolean(window.caseModuleLoaded)), false);
    await invalid.context.close(); checks++;
    for (const role of ['owner', 'coowner']) {
      const manager = await scenario({ pageName: 'ThreeDViewer.html', account: { uuid: role }, role });
      await manager.page.waitForFunction(() => window.caseModuleLoaded);
      await manager.page.goto(`${origin}/src/pages/case_list.html`);
      if (role === 'coowner') await manager.page.setViewportSize({ width: 390, height: 844 });
      await manager.page.evaluate(async () => {
        window.selectedCaseId = 42;
        await (await import('/src/js/shared/caseShareControls.js')).refreshCaseShareControls(42);
      });
      assert.equal(await manager.page.locator('#copy3dLinkBtn').isEnabled(), true);
      await manager.page.getByRole('button', { name: 'Manage guest links', exact: true }).click();
      await manager.page.getByRole('heading', { name: 'Guest links', exact: true }).waitFor();
      await manager.page.locator('.gl-badge').getByText('Active', { exact: true }).waitFor();
      await manager.page.getByRole('button', { name: 'Create replacement', exact: true }).click();
      const input = manager.page.getByRole('textbox', { name: 'Guest link URL' });
      await input.waitFor();
      assert.match(await input.inputValue(), /#share=synthetic-created-token$/);
      const replacementCount = () => manager.calls.filter(call => call.path.endsWith('/case/share/replace')).length;
      assert.equal(replacementCount(), 1);
      await manager.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copiedGuestLink = value; } } }));
      await manager.page.getByRole('button', { name: 'Copy link', exact: true }).click();
      await manager.page.getByText('Link copied. Its expiry stays the same.', { exact: true }).waitFor();
      assert.equal(await manager.page.evaluate(() => window.copiedGuestLink), await input.inputValue());
      assert.equal(replacementCount(), 1);
      assert.equal(await manager.page.evaluate(() => document.querySelector('.guest-links-dialog').scrollWidth <= document.querySelector('.guest-links-dialog').clientWidth), true);
      if (process.env.SMARTRPD_ACCESS_SCREENSHOTS) await manager.page.screenshot({ path: path.join(root, '.access-work', `guest-links-${role}.png`) });
      await manager.page.getByRole('button', { name: 'Done', exact: true }).click();
      await manager.page.getByRole('button', { name: 'Manage guest links', exact: true }).click();
      await manager.page.getByRole('button', { name: 'Copy link', exact: true }).waitFor();
      assert.equal(replacementCount(), 1);
      await manager.page.getByRole('button', { name: 'Done', exact: true }).click();
      manager.invalidateToken();
      await manager.page.getByRole('button', { name: 'Manage guest links', exact: true }).click();
      await manager.page.getByRole('button', { name: 'Create replacement', exact: true }).waitFor();
      assert.equal(await input.isVisible(), false);
      assert.equal(replacementCount(), 1);
      assert.equal(await manager.page.getByRole('button', { name: 'Revoke all guest links', exact: true }).count(), role === 'owner' ? 1 : 0);
      await manager.page.getByRole('button', { name: 'Revoke my link', exact: true }).click();
      await manager.page.getByText('You have no active guest link for this case.', { exact: true }).waitFor();
      assert.ok(manager.calls.some(call => call.path.endsWith('/case/share/revoke')));
      if (role === 'owner') {
        await manager.page.getByRole('button', { name: 'Revoke all guest links', exact: true }).click();
        assert.equal(manager.calls.filter(call => call.path.endsWith('/case/share/revoke-all')).length, 0);
        await manager.page.getByRole('button', { name: 'Confirm revoke all', exact: true }).click();
        await manager.page.getByText('All guest links for this case were revoked.', { exact: true }).waitFor();
        assert.ok(manager.calls.some(call => call.path.endsWith('/case/share/revoke-all')));
      }
      await manager.context.close(); checks++;
    }
    console.log(`Passed ${checks} isolated browser access scenarios.`);
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
