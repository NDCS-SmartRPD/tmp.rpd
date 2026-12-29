const {
  chromium
} = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  assert = require('assert/strict');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'tools'), { recursive: true });
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  fs.readFile(file, (e, b) => {
    res.writeHead(e ? 404 : 200, {
      'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'
    }).end(e ? '' : b);
  });
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`,
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true
    });
  let checks = 0;
  try {
    for (const config of [{
      user: false,
      admin: false,
      width: 390
    }, {
      user: true,
      admin: false,
      width: 320
    }, {
      user: true,
      admin: true,
      width: 1440
    }]) {
      const ctx = await browser.newContext({
        viewport: {
          width: config.width,
          height: 900
        }
      });
      let saved = [],
        requests = [];
      await ctx.addInitScript(c => {
        if (c.user) localStorage.setItem('loggedInUser', JSON.stringify({
          uuid: 'synthetic-user',
          isAdmin: 1
        }));
      }, config);
      await ctx.route('https://live.api.smartrpdai.com/**', async route => {
        const request = route.request(),
          url = request.url(),
          body = request.postDataJSON();
        requests.push(url);
        let value = {
          ok: true
        };
        if (url.endsWith('/session')) value = {
          schemaVersion: 1,
          isAdmin: config.admin,
          authMs: 2
        };else if (url.endsWith('/history')) value = {
          rows: saved.map(report => ({
            report,
            createdAt: new Date().toISOString(),
            submittedBy: 'You'
          })),
          truncated: false
        };else if (url.endsWith('/save')) {
          saved.push(body[1]);
          value = {
            saved: true
          };
        } else if (url.endsWith('/upload')) value = {
          ok: true,
          receivedBytes: 262144
        };else if (url.endsWith('/probe') && body[1].kind === 'download') return route.fulfill({
          contentType: 'application/octet-stream',
          body: Buffer.alloc(1048576)
        });
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify(value)
        });
      });
      const page = await ctx.newPage(),
        errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + '/src/pages/network_test.html');
      if (!config.user) {
        await page.getByRole('link', {
          name: 'Sign in',
          exact: true
        }).waitFor();
        assert.equal(requests.length, 0);
        checks++;
      } else {
        await page.locator('#ndApp').waitFor({
          state: 'visible'
        });
        assert.equal(await page.locator('#ndScopeLabel').isVisible(), config.admin);
        await page.click('#ndStart');
        await page.waitForFunction(() => document.querySelector('#ndSaveState').textContent.includes('Saved to'));
        assert.equal(saved.length, 1);
        assert.equal(saved[0].status, 'complete');
        assert.equal(saved[0].metrics.downloadBytes, 1048576);
        assert(!JSON.stringify(saved).includes('synthetic-user'));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await page.locator('#ndHTML').click();
        assert.equal(errors.length, 0, errors.join('\n'));
        checks += 6;
        await page.screenshot({
          path: path.join(root, `tools/network-diagnostics-${config.width}.png`),
          fullPage: true
        });
      }
      await ctx.close();
    }
    // Exercise the real parent/bridge protocol with a deterministic child viewer.
    const context = await browser.newContext({
      viewport: {
        width: 1280,
        height: 900
      }
    });
    let savedCase = null;
    await context.addInitScript(() => localStorage.setItem('loggedInUser', JSON.stringify({
      uuid: 'case-user'
    })));
    await context.route('https://live.api.smartrpdai.com/**', async route => {
      const url = route.request().url(),
        body = route.request().postDataJSON();
      let value = {
        ok: true
      };
      if (url.endsWith('/session')) value = {
        schemaVersion: 1,
        isAdmin: false,
        authMs: 1
      };else if (url.endsWith('/history')) value = {
        rows: []
      };else if (url.endsWith('/case/user/findall/get')) value = [{
        id: 42,
        case_id: 'Synthetic test case'
      }];else if (url.endsWith('/files/manifest')) value = {
        schemaVersion: 1,
        version: 'jaw:1:1',
        files: [{
          kind: 'jaw',
          occupied: true,
          byteSize: 1000,
          encodedBytes: 1336
        }]
      };else if (url.endsWith('/upload')) value = {
        ok: true,
        receivedBytes: 262144
      };else if (url.endsWith('/save')) {
        savedCase = body[1];
        value = {
          saved: true
        };
      } else if (url.endsWith('/probe') && body[1].kind === 'download') return route.fulfill({
        contentType: 'application/octet-stream',
        body: Buffer.alloc(1048576)
      });
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(value)
      });
    });
    await context.route('**/ThreeDViewer.html?*', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><button id="center-load-button">Scan</button><script type="module">
      import {installNetworkDiagnosticsBridge} from '/src/js/pages/networkDiagnosticsBridge.js';
      installNetworkDiagnosticsBridge();window.__caseAccess={state:'allowed'};window.viewerLoadTimings=[{stage:'framework/denture mesh loading',durationMs:10}];
      document.querySelector('button').onclick=()=>{window.viewerLoadTimings.push({stage:'first scan frame',durationMs:20},{stage:'mesh decode/parse/render',durationMs:7},{stage:'case heatmaps ready',durationMs:30});window.dispatchEvent(new CustomEvent('smartrpd:scan-visible',{detail:{vertices:12}}));};
      </script>`
    }));
    const casePage = await context.newPage();
    await casePage.goto(origin + '/src/pages/network_test.html');
    await casePage.locator('#ndApp').waitFor({
      state: 'visible'
    });
    await casePage.selectOption('#ndKind', 'case');
    await casePage.locator('#ndCase option[value="42"]').waitFor({
      state: 'attached'
    });
    await casePage.selectOption('#ndCase', '42');
    await casePage.click('#ndStart');
    await casePage.waitForFunction(() => document.querySelector('#ndSaveState').textContent.includes('Saved to'));
    assert.equal(savedCase.kind, 'case');
    assert.equal(savedCase.caseIntID, 42);
    assert.equal(savedCase.metrics.vertices, 12);
    assert.equal(savedCase.metrics.meshPrepareMs, 7);
    assert(savedCase.metrics.pageToFirstScanMs >= 0);
    assert.equal(await casePage.locator('iframe').count(), 0);
    checks += 6;
    await context.close();
    console.log(`${checks} diagnostics browser assertions passed`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
