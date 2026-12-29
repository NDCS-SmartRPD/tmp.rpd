// Opt-in integration: marked synthetic fixture only; never prints credentials.
const {
    chromium
  } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path'),
  assert = require('assert/strict');
const root = path.resolve(__dirname, '..'),
  f = JSON.parse(fs.readFileSync(process.env.SMART_RPD_AB_FIXTURE, 'utf8'));
assert(['https://api.smartrpdai.com', 'https://live.api.smartrpdai.com'].includes(f.apiOrigin));
assert(f.accounts.owner.uuid.startsWith('smoke_'));
const live = f.apiOrigin === 'https://live.api.smartrpdai.com';
if (live) assert.equal(process.env.SMART_RPD_AB_ALLOW_LIVE, '1');
const base = live ? 'https://ndcs-smartrpd.github.io/tmp.rpd' : 'http://localhost:8089',
  api = f.apiOrigin + '/api/smartrpd';
let server;
(async () => {
  const login = await fetch(api + '/user/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify([{
      machine_id: f.webMachine
    }, {
      username: f.accounts.owner.username,
      password: f.accounts.owner.password
    }])
  });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).successful, true);
  if (!live) {
    server = http.createServer((req, res) => {
      const file = path.resolve(root, '.' + new URL(req.url, 'http://local').pathname);
      if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
      fs.readFile(file, (e, b) => res.writeHead(e ? 404 : 200, {
        'Content-Type': {
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.html': 'text/html',
          '.png': 'image/png',
          '.svg': 'image/svg+xml',
          '.woff2': 'font/woff2'
        }[path.extname(file)] || 'application/octet-stream'
      }).end(e ? '' : b));
    });
    await new Promise(r => server.listen(8089, 'localhost', r));
  }
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const ctx = await browser.newContext({
      viewport: {
        width: 1366,
        height: 1000
      }
    });
    await ctx.addInitScript(({
      uuid,
      api,
      live
    }) => {
      if (!live) window.SMARTRPD_API_BASE = api;
      localStorage.setItem('loggedInUser', JSON.stringify({
        uuid,
        isAdmin: 0
      }));
    }, {
      uuid: f.accounts.owner.uuid,
      api,
      live
    });
    const page = await ctx.newPage(),
      saved = [],
      assets = [],
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (r.url().endsWith('/diagnostics/save')) {
        const report = r.postDataJSON()?.[1];
        if (report?.comparison) saved.push(report);
      }
      if (r.url().includes('/dist/diagnostics/')) assets.push(new URL(r.url()).pathname);
    });
    await page.goto(base + '/src/pages/network_test.html');
    await page.locator('#ndApp').waitFor({
      state: 'visible',
      timeout: 30000
    });
    await page.selectOption('#ndKind', 'comparison');
    await page.locator(`#ndCase option[value="${f.caseId}"]`).waitFor({
      state: 'attached'
    });
    await page.selectOption('#ndCase', String(f.caseId));
    const pairs = Number(process.env.SMART_RPD_AB_PAIRS || 3);
    await page.selectOption('#ndABPairs', String(pairs));
    await page.check('#ndABWarmup');
    await page.check('#ndABConsent');
    await page.click('#ndStart');
    await page.waitForFunction(() => /Comparison (finished|stopped|cancelled)/.test(document.querySelector('#ndRunState').textContent), null, {
      timeout: 600000
    });
    const state = await page.locator('#ndRunState').innerText(),
      status = await page.locator('#ndABStatus').innerText();
    assert.equal(state, 'Comparison finished', status);
    assert.equal(saved.length, 2 * (pairs + 1));
    assert(saved.every(r => r.status === 'complete'));
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(errors.length, 0, errors.join('\n'));
    assert(assets.some(s => s.endsWith('before-27e17c3.js')) && assets.some(s => s.endsWith('current-fa3d7b9.js')));
    const summary = await page.evaluate(async ({
      saved,
      base
    }) => (await import(base + '/src/js/shared/networkComparison.js')).comparisonSummary(saved), {
      saved,
      base
    });
    assert.equal(summary.pairs, pairs);
    const download = page.waitForEvent('download');
    await page.click('#ndABHTML');
    const d = await download;
    const html = fs.readFileSync(await d.path(), 'utf8');
    assert(html.includes('Frontend-only comparison'));
    await page.reload();
    await page.locator('#ndApp').waitFor({
      state: 'visible'
    });
    await page.locator('#ndABHistory button').first().click();
    assert((await page.locator('#ndABStatus').innerText()).includes(`${pairs} matched complete pairs`));
    const output = process.env.SMART_RPD_AB_REPORT;
    assert(output);
    fs.writeFileSync(output, JSON.stringify({
      passed: true,
      apiOrigin: f.apiOrigin,
      webBase: base,
      status,
      summary,
      pageErrors: errors,
      requestedSnapshotAssets: [...new Set(assets)],
      endedUtc: new Date().toISOString()
    }, null, 2));
    console.log(JSON.stringify({
      passed: true,
      pairs: summary.pairs,
      metrics: summary.metrics.filter(m => ['pageToFirstScanMs', 'firstScanMs', 'analysisReadyMs'].includes(m.key))
    }));
    await ctx.close();
  } finally {
    await browser.close();
    if (server) server.close();
  }
})().catch(e => {
  console.error(e.message);
  if (server) server.close();
  process.exitCode = 1;
});
