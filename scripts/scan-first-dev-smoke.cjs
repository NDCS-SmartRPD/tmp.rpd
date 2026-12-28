const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const assert = require("node:assert/strict");
const fixture = JSON.parse(fs.readFileSync(process.env.SMART_RPD_SMOKE_FIXTURE, "utf8"));
assert.equal(fixture.apiOrigin, "https://api.smartrpdai.com");
const localRoot = process.env.SMART_RPD_WEB_ROOT;
const api = fixture.apiOrigin + "/api/smartrpd";
const productionCalls = [];
const results = [];
let server;
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
async function apiPost(endpoint, payload) {
  const res = await fetch(api + endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify([{ machine_id: fixture.machineId, uuid: fixture.accounts.owner.uuid, caseIntID: fixture.caseId }, payload]),
    signal: AbortSignal.timeout(15000) });
  assert.equal(res.status, 200, endpoint);
  return res.json();
}
async function run(browser, webBase, label) {
  let phase = "start";
  const contexts = [];
  async function context(account) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    contexts.push(ctx);
    await ctx.addInitScript(({ api, account }) => {
      window.SMARTRPD_API_BASE = api;
      localStorage.setItem("smartrpd.tour.case_list.v1", "1");
      if (account) localStorage.setItem("loggedInUser", JSON.stringify({ uuid: account.uuid, username: account.username, isAdmin: 0 }));
    }, { api, account: account ? { uuid: account.uuid, username: account.username } : null });
    await ctx.route("https://live.api.smartrpdai.com/**", route => {
      productionCalls.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    return ctx;
  }
  try {
    const ownerContext = await context(null);
    const page = await ownerContext.newPage();
    const errors = [];
    const fileCalls=[];
    page.on("request",req=>{if(req.url().startsWith(api)&&/\/(files\/manifest|stl\/slot\/get)$/.test(req.url()))fileCalls.push({path:new URL(req.url()).pathname,body:req.postDataJSON()});});
    page.on("pageerror", error => errors.push(error.message));
    phase = "published-login";
    await page.goto(`${webBase}/index.html`, { waitUntil: "domcontentloaded" });
    await page.locator("#username").fill(fixture.accounts.owner.username);
    await page.locator("#password").fill(fixture.accounts.owner.password);
    await Promise.all([
      page.waitForURL("**/src/pages/case_list.html", { timeout: 30000 }),
      page.locator("#signin-btn").click(),
    ]);
    results.push({ site: label, check: "login", result: "passed" });
    const detail = await apiPost("/case/get/" + fixture.caseId);
    assert.match(detail.case_id, /^PERF_SMOKE_/);
    const id = await page.evaluate(async ({ base, caseId }) => {
      const { lol } = await import(`${base}/src/js/shared/crypt.js`);
      return lol(caseId);
    }, { base: webBase, caseId: fixture.caseId });
    const viewer = `${webBase}/src/pages/ThreeDViewer.html?id=${encodeURIComponent(id)}`;
    let releaseHeatmaps;
    let heatmapHeld=false;
    const heatmapGate=new Promise(resolve=>releaseHeatmaps=resolve);
    if(label === "local-new-frontend") await page.route("**/dll/compute-occlusion",async route=>{
      heatmapHeld=true; await heatmapGate; await route.continue();
    });
    phase = "owner-case-access";
    await page.goto(viewer, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__caseAccess?.state === "allowed", { timeout: 30000 });
    assert.equal(await page.evaluate(() => window.__caseAccess.role), "owner");
    phase = "owner-STL-render";
    await page.locator("#container3D canvas").first().waitFor({ timeout: 60000 });
    await page.waitForFunction(() => window.viewerLoadTimings?.some(t => t.stage === "framework/denture mesh loading"), { timeout: 60000 });
    const meshTiming = await page.evaluate(() => window.viewerLoadTimings.find(t => t.stage === "framework/denture mesh loading")?.durationMs);
    assert.equal(await page.locator("#design-upload-prompt").count(), 0);
    if (label === "local-new-frontend") {
      const timing = await page.evaluate(() => window.smartrpdPerformance?.filter(t => t.requestId && t.serverTiming).length || 0);
      assert.ok(timing > 0);
    }
    results.push({ site: label, check: "owner-access-and-STL-render", result: "passed", meshLoadMs: meshTiming, pageErrors: errors.length });
    phase = "original-scan-before-heatmaps";
    await page.locator("#center-load-button").evaluate(el=>el.click());
    await page.waitForFunction(stage=>window.viewerLoadTimings?.some(t=>t.stage===stage),label==="local-new-frontend"?"first scan frame":"case assets (on demand)",{timeout:60000});
    if(label === "local-new-frontend") {
      assert.equal(heatmapHeld,true);
      assert.equal(await page.evaluate(()=>window.viewerLoadTimings.some(t=>t.stage==="case heatmaps ready")),false);
      releaseHeatmaps();
      await page.waitForFunction(()=>window.viewerLoadTimings?.some(t=>t.stage==="case heatmaps ready"),null,{timeout:60000});
      assert.equal(fileCalls.filter(x=>x.path.endsWith("/files/manifest")).length,1);
      const slots=fileCalls.filter(x=>x.path.endsWith("/stl/slot/get"));
      assert.equal(slots.length,1,"Only occupied slot should download");
      results.push({site:label,check:"scan-visible-before-native-response-and-empty-slot-reads-eliminated",result:"passed"});
      phase="metadata-only-upload-controls";
      await page.goto(`${webBase}/src/pages/case_list.html`,{waitUntil:"domcontentloaded"});
      await page.locator(`[data-case-id="${fixture.caseId}"]`).first().click();
      await page.locator("#upload3dFileBtn").click();
      fileCalls.length=0;
      await page.locator('[data-upload-choice="stl"]').click();
      await page.locator("#uploadSlotList .upload-slot-row").first().waitFor();
      assert.equal(await page.locator("#uploadSlotList .upload-slot-row").count(),4);
      assert.equal(fileCalls.filter(x=>x.path.endsWith("/files/manifest")).length,1);
      assert.equal(fileCalls.filter(x=>x.path.endsWith("/stl/slot/get")).length,0);
      assert.ok(await page.locator("#uploadSlotList").innerText());
      results.push({site:label,check:"upload-controls-use-one-metadata-request-and-zero-file-probes",result:"passed"});
    }
    phase = "outsider-denial";
    const outsider = await context(fixture.accounts.outsider);
    const denied = await outsider.newPage();
    await denied.goto(viewer, { waitUntil: "domcontentloaded" });
    await denied.getByRole("heading", { name: "Access denied", exact: true }).waitFor({ timeout: 30000 });
    assert.equal(await denied.locator("#container3D canvas").count(), 0);
    results.push({ site: label, check: "outsider-denial", result: "passed" });
    phase = "guest-link";
    const link = await apiPost("/case/share/replace", { caseIntID: fixture.caseId });
    const guest = await context(null);
    const guestPage = await guest.newPage();
    await guestPage.goto(viewer + "#share=" + encodeURIComponent(link.token), { waitUntil: "domcontentloaded" });
    await guestPage.waitForFunction(() => window.__caseAccess?.state === "allowed", { timeout: 30000 });
    assert.equal(await guestPage.evaluate(() => window.__caseAccess.principalType), "share");
    await guestPage.getByRole("status").filter({ hasText: "Read-only guest link" }).waitFor();
    assert.equal(new URL(guestPage.url()).hash, "");
    await guestPage.locator("#container3D canvas").first().waitFor({ timeout: 60000 });
    await guestPage.waitForFunction(() => window.viewerLoadTimings?.some(t => t.stage === "framework/denture mesh loading"), { timeout: 60000 });
    results.push({ site: label, check: "read-only-guest-access-and-STL-render", result: "passed" });
    let releaseGuestHeatmaps;
    if(label === "local-new-frontend") {
      const gate=new Promise(resolve=>releaseGuestHeatmaps=resolve);
      await guestPage.route("**/dll/compute-occlusion",async route=>{await gate;await route.continue();});
      await guestPage.locator("#center-load-button").evaluate(el=>el.click());
      await guestPage.waitForFunction(()=>window.viewerLoadTimings?.some(t=>t.stage==="first scan frame"),null,{timeout:60000});
    }
    phase = "revoked-link";
    await apiPost("/case/share/revoke", { caseIntID: fixture.caseId });
    await guestPage.evaluate(async api => {
      try { await fetch(api + "/stl/get", { method: "POST", headers: { "Content-Type": "application/json" }, body: "[{}]" }); } catch {}
    }, api);
    await guestPage.getByRole("heading", { name: "Guest link unavailable", exact: true }).waitFor({ timeout: 30000 });
    assert.equal(await guestPage.evaluate(() => window.__caseAccess.state), "blocked");
    releaseGuestHeatmaps?.();
    if(label === "local-new-frontend") {
      await guestPage.waitForFunction(()=>window.ensureCaseHeatmaps!=null);
      assert.equal(await guestPage.evaluate(()=>window.ensureCaseHeatmaps()),false);
      assert.equal(await guestPage.evaluate(()=>window.viewerLoadTimings.some(t=>t.stage==="case heatmaps ready")),false);
      assert.equal(await guestPage.locator("#container3D").isVisible(),false);
    }
    results.push({ site: label, check: "revoked-link-blocked-including-pending-enrichment", result: "passed" });
    assert.equal(productionCalls.length, 0, "An isolated test attempted to call production");
  } catch (error) {
    console.error("Failure detail:",error.message);
    results.push({ site: label, check: phase, result: "failed", error: error.name });
    throw new Error(`${label}: ${phase}: ${error.name}`, { cause: error });
  } finally { for (const ctx of contexts) await ctx.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    await run(browser, "https://ndcs-smartrpd.github.io/tmp.rpd", "published-frontend");
    if (localRoot) {
      const root = path.resolve(localRoot);
      server = http.createServer((req, res) => {
        const file = path.resolve(root, "." + decodeURIComponent(new URL(req.url, "http://localhost").pathname));
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        fs.readFile(file, (error, data) => {
          res.writeHead(error ? 404 : 200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
          res.end(error ? "" : data);
        });
      });
      await new Promise((resolve, reject) => { server.once("error", reject); server.listen(8089, "localhost", resolve); });
      await run(browser, "http://localhost:8089", "local-new-frontend");
    }
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    console.log(JSON.stringify({ results, productionApiCalls: productionCalls.length }, null, 2));
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
