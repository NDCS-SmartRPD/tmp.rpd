const {
    chromium
  } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path'),
  assert = require('assert/strict');
const root = path.resolve(__dirname, '..'),
  server = http.createServer((req, res) => {
    const f = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
    if (!f.startsWith(root + path.sep)) return res.writeHead(403).end();
    fs.readFile(f, (e, b) => res.writeHead(e ? 404 : 200, {
      'Content-Type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html'
    }).end(e ? '' : b));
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
    for (const scenario of ['complete', 'cancel', 'changed']) {
      const ctx = await browser.newContext({
        viewport: {
          width: scenario === 'complete' ? 390 : 1280,
          height: 900
        }
      });
      const saved = [],
        variants = [];
      let manifests = 0;
      await ctx.addInitScript(() => localStorage.setItem('loggedInUser', JSON.stringify({
        uuid: 'fixture+account/id=',
        isAdmin: 0
      })));
      await ctx.route('https://live.api.smartrpdai.com/**', async route => {
        const url = route.request().url(),
          b = route.request().postDataJSON();
        let v = {
          ok: true
        };
        if (url.endsWith('/session')) v = {
          schemaVersion: 1,
          isAdmin: false,
          authMs: 2
        };else if (url.endsWith('/history')) v = {
          rows: saved.map(report => ({
            report,
            createdAt: new Date().toISOString(),
            submittedBy: 'You'
          }))
        };else if (url.endsWith('/case/user/findall/get')) v = [{
          id: 42,
          case_id: 'Synthetic'
        }];else if (url.endsWith('/files/manifest')) {
          manifests++;
          v = {
            schemaVersion: 1,
            version: scenario === 'changed' && manifests >= 3 ? 'jaw:2:1' : 'jaw:1:1',
            files: [{
              kind: 'jaw',
              occupied: true,
              byteSize: 1048576,
              encodedBytes: 1398104
            }]
          };
        } else if (url.endsWith('/save')) {
          saved.push(b[1]);
          v = {
            saved: true
          };
        }
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify(v)
        });
      });
      await ctx.route('**/ThreeDViewer.html?*', async route => {
        const variant = new URL(route.request().url()).searchParams.get('diagnosticVariant');
        variants.push(variant);
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><button id="center-load-button">Scan</button><script type="module">import {installNetworkDiagnosticsBridge} from '/src/js/pages/networkDiagnosticsBridge.js';installNetworkDiagnosticsBridge();window.__caseAccess={state:'allowed'};window.viewerLoadTimings=[{stage:'framework/denture mesh loading',durationMs:10}];window.smartrpdPerformance=[];document.querySelector('button').onclick=()=>setTimeout(()=>{window.viewerLoadTimings.push({stage:'first scan frame',durationMs:${variant === 'before' ? 200 : 100}},{stage:'mesh decode/parse/render',durationMs:${variant === 'before' ? 50 : 25}}${variant === 'current' ? ',{stage:"case heatmaps ready",durationMs:110}' : ''});window.smartrpdPerformance.push({stage:'api.headers',status:200,endpoint:'/stl/get',durationMs:5,requestId:'sample'},{stage:'api.body-json',requestId:'sample',durationMs:10});window.dispatchEvent(new CustomEvent('smartrpd:scan-visible',{detail:{vertices:12}}));},${scenario === 'cancel' ? 10000 : variant === 'before' ? 200 : 100});</script>`
        });
      });
      const page = await ctx.newPage(),
        errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + '/src/pages/network_test.html');
      await page.locator('#ndApp').waitFor({
        state: 'visible'
      });
      await page.selectOption('#ndKind', 'comparison');
      await page.locator('#ndCase option[value="42"]').waitFor({
        state: 'attached'
      });
      await page.selectOption('#ndCase', '42');
      await page.selectOption('#ndABPairs', '2');
      await page.check('#ndABConsent');
      if (scenario !== 'complete') await page.uncheck('#ndABWarmup');
      await page.click('#ndStart');
      if (scenario === 'cancel') {
        await page.locator('iframe').waitFor();
        await page.click('#ndStop');
      }
      await page.waitForFunction(() => /Comparison (finished|cancelled|stopped)/.test(document.querySelector('#ndRunState').textContent), null, {
        timeout: 60000
      });
      if (scenario === 'complete') {
        assert.equal(saved.length, 6);
        assert.deepEqual(variants, ['before', 'current', 'before', 'current', 'current', 'before']);
        assert.equal(saved.filter(r => r.comparison.warmup).length, 2);
        assert((await page.locator('#ndABStatus').innerText()).includes('2 matched complete pairs'));
        assert((await page.locator('#ndABMetrics').innerText()).includes('50.0% faster'));
        assert(!JSON.stringify(saved).includes('fixture+account'));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        const d = page.waitForEvent('download');
        await page.click('#ndABHTML');
        assert.equal((await d).suggestedFilename(), 'smartrpd-before-current.html');
        await page.locator('#ndABHistory button').first().click();
        assert((await page.locator('#ndABStatus').innerText()).includes('Loaded from central history'));
        checks += 9;
      } else {
        assert.equal(variants.length, 1);
        assert.equal(saved.length, 1);
        assert.equal(saved[0].status, scenario === 'changed' ? 'partial' : 'cancelled');
        if (scenario === 'changed') assert.equal(saved[0].failureCode, 'CASE_CHANGED');
        checks += 3;
      }
      assert.equal(await page.locator('iframe').count(), 0);
      assert.equal(errors.length, 0, errors.join('\n'));
      checks += 2;
      await ctx.close();
    }
    console.log(`${checks} comparison browser assertions passed`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
