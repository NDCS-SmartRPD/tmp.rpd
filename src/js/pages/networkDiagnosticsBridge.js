import { parseServerTiming } from '../shared/networkDiagnostics.js';
export function installNetworkDiagnosticsBridge() {
  const nonce = new URLSearchParams(location.search).get('diagnostic');
  if (!/^[a-f0-9-]{36}$/i.test(nonce || '') || window.parent === window) return false;
  try {
    if (window.parent.location.origin !== location.origin) return false;
  } catch {
    return false;
  }
  const before = new URLSearchParams(location.search).get('diagnosticVariant') === 'before';
  window.__networkDiagnosticsEnabled = true;
  let done = false,
    clicked = false,
    visible = null,
    observer = null,
    count = null,
    longest = null;
  const previous = new Set();
  const post = (type, value = {}) => window.parent.postMessage({
    channel: 'smartrpd-diagnostics',
    nonce,
    type,
    ...value
  }, location.origin);
  const cleanup = () => {
    clearInterval(timer);
    clearTimeout(deadline);
    observer?.disconnect();
    window.removeEventListener('smartrpd:scan-visible', onScan);
  };
  function fail() {
    if (done) return;
    done = true;
    post('failed', {
      code: 'VIEWER_FAILED'
    });
    cleanup();
  }
  function onScan(event) {
    visible = event.detail;
    if (!visible?.vertices) return fail();
    post('progress', {
      phase: 'scan-visible'
    });
  }
  window.addEventListener('smartrpd:scan-visible', onScan);
  window.addEventListener('smartrpd:case-access-lost', fail, {
    once: true
  });
  window.addEventListener('smartrpd:case-page-blocked', fail, {
    once: true
  });
  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
    count = 0;
    longest = 0;
    observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        count++;
        longest = Math.max(longest, entry.duration);
      }
    });
    observer.observe({
      type: 'longtask',
      buffered: true
    });
  }
  const deadline = setTimeout(fail, 300000);
  const timer = setInterval(() => {
    if (done) return;
    if (window.__caseAccess?.state === 'blocked') return fail();
    const stages = window.viewerLoadTimings || [];
    if (!clicked && window.__caseAccess?.state === 'allowed' && stages.some(s => s.stage === 'framework/denture mesh loading')) {
      const button = document.getElementById('center-load-button');
      if (!button || button.disabled) return;
      clicked = true;
      (window.smartrpdPerformance || []).forEach(e => previous.add(e));
      post('progress', {
        phase: 'loading-scan'
      });
      window.__diagnosticScanStartedAt = performance.now();
      button.click();
    }
    const first = stages.find(s => s.stage === 'first scan frame'),
      ready = before ? first : stages.find(s => s.stage === 'case heatmaps ready');
    if (!clicked || !first || !ready || !visible) return;
    const timings = (window.smartrpdPerformance || []).filter(e => !previous.has(e));
    const mesh = timings.find(e => e.stage === 'api.headers' && e.status === 200 && /\/(stl\/get|parameterisation\/mesh\/getall)$/.test(e.endpoint || ''));
    const body = mesh && timings.find(e => e.stage === 'api.body-json' && e.requestId === mesh.requestId);
    const analysisErrors = timings.filter(e => e.stage === 'api.headers' && String(e.endpoint).includes('/dll/') && e.status >= 400).length;
    const spans = parseServerTiming(mesh?.serverTiming || '');
    done = true;
    post('complete', {
      meshSource: mesh?.endpoint.endsWith('/stl/get') ? 'stl' : mesh ? 'parameterisation' : 'unknown',
      metrics: {
        firstScanMs: first.durationMs,
        analysisReadyMs: ready.durationMs,
        vertices: visible.vertices,
        meshPrepareMs: stages.filter(s => s.stage === 'mesh decode/parse/render').at(-1)?.durationMs ?? null,
        longestTaskMs: longest,
        longTaskCount: count,
        heapBytes: performance.memory?.usedJSHeapSize ?? null,
        meshHeadersMs: mesh?.durationMs ?? null,
        meshBodyJsonMs: body?.durationMs ?? null,
        ...spans,
        viewerWidth: window.innerWidth,
        viewerHeight: window.innerHeight,
        analysisErrors
      }
    });
    cleanup();
  }, 150);
  window.addEventListener('pagehide', cleanup, {
    once: true
  });
  return true;
}
