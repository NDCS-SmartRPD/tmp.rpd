// Diagnostic records contain coarse capabilities and timings, never raw UA, URLs or case contents.
export const DIAGNOSTICS_SCHEMA = 1;
export const METRIC_LABELS = {
  authMs: 'Session verification on server',
  latencyMedianMs: 'API round-trip median',
  latencyJitterMs: 'API round-trip spread',
  downloadMbps: 'Download probe throughput',
  downloadBytes: 'Download probe bytes',
  downloadTtfbMs: 'Download time to headers',
  downloadTransferMs: 'Download body read',
  uploadRoundTripMbps: 'Upload round-trip throughput',
  uploadRequestBytes: 'Upload request bytes',
  uploadTotalMs: 'Upload round trip',
  manifestMs: 'File manifest',
  caseBytes: 'Original jaw STL bytes (manifest)',
  caseEncodedBytes: 'Original jaw base64 bytes (manifest)',
  firstScanMs: 'Scan button to first visible scan',
  viewerStartupMs: 'Viewer startup before scan request',
  pageToFirstScanMs: 'Viewer open to first visible scan',
  meshPrepareMs: 'Mesh decode / parse / scene preparation',
  analysisReadyMs: 'Analysis/overlays ready',
  longestTaskMs: 'Longest main-thread task',
  longTaskCount: 'Main-thread tasks over 50 ms',
  heapBytes: 'JS heap at capture',
  meshHeadersMs: 'Mesh time to response headers',
  meshBodyJsonMs: 'Mesh body read + JSON parse',
  serverAppMs: 'Server time before headers',
  dbWaitMs: 'Main DB pool wait',
  dbQueryMs: 'Main DB query total',
  vertices: 'Rendered jaw vertices',
  viewerWidth: 'Preview width',
  viewerHeight: 'Preview height',
  analysisErrors: 'Analysis request errors'
};
export function round(value) {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}
export function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}
export function throughputMbps(bytes, milliseconds) {
  return bytes > 0 && milliseconds > 0 ? round(bytes * 8 / milliseconds / 1000) : null;
}
export function parseServerTiming(value = '') {
  const result = {};
  for (const [name, target] of [['app', 'serverAppMs'], ['db_wait', 'dbWaitMs'], ['db_query', 'dbQueryMs']]) {
    const match = value.match(new RegExp(`(?:^|,)\\s*${name};dur=([0-9.]+)`));
    result[target] = match && Number.isFinite(Number(match[1])) ? Number(match[1]) : null;
  }
  return result;
}
export function environmentSnapshot(connectionType = 'unknown', nav = globalThis.navigator || {}, view = globalThis.window || {}) {
  const ua = nav.userAgent || '';
  const variants = [['Edge', /Edg(?:A|iOS)?\/([0-9]+)/], ['Opera', /(?:OPR|OPiOS)\/([0-9]+)/], ['Samsung', /SamsungBrowser\/([0-9]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([0-9]+)/], ['Chrome', /(?:Chrome|CriOS)\/([0-9]+)/], ['Safari', /Version\/([0-9]+).*Safari/]];
  let browser = 'Other',
    browserMajor = null;
  for (const [name, regex] of variants) {
    const m = ua.match(regex);
    if (m) {
      browser = name;
      browserMajor = Number(m[1]);
      break;
    }
  }
  const ipad = /iPad/.test(ua) || /Mac/.test(nav.platform || '') && nav.maxTouchPoints > 1;
  const os = ipad || /iPhone|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const deviceClass = ipad || /Android/.test(ua) && !/Mobile/.test(ua) ? 'tablet' : /iPhone|iPod|Android.*Mobile/.test(ua) ? 'phone' : ua ? 'desktop' : 'unknown';
  const connection = nav.connection || nav.mozConnection || nav.webkitConnection;
  const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  return {
    browser,
    browserMajor,
    os,
    deviceClass,
    connectionType: ['wifi', 'cellular', 'wired', 'vpn', 'unknown'].includes(connectionType) ? connectionType : 'unknown',
    effectiveType: ['slow-2g', '2g', '3g', '4g'].includes(connection?.effectiveType) ? connection.effectiveType : 'unknown',
    viewportWidth: finite(view.innerWidth),
    viewportHeight: finite(view.innerHeight),
    pixelRatio: finite(view.devicePixelRatio),
    logicalCpus: finite(nav.hardwareConcurrency),
    deviceMemoryGiB: finite(nav.deviceMemory),
    reportedDownlinkMbps: finite(connection?.downlink),
    reportedRttMs: finite(connection?.rtt),
    saveData: typeof connection?.saveData === 'boolean' ? connection.saveData : null,
    longTasksSupported: typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask') === true,
    memorySupported: Boolean(globalThis.performance?.memory)
  };
}
export function newRunId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const h = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function formatMetric(key, value) {
  if (!Number.isFinite(value)) return 'Unavailable';
  if (/Bytes$/.test(key) || ['caseBytes', 'downloadBytes', 'uploadRequestBytes'].includes(key)) {
    if (value >= 1048576) return `${(value / 1048576).toFixed(1)} MiB`;
    return `${(value / 1024).toFixed(1)} KiB`;
  }
  if (/Mbps$/.test(key)) return `${value.toFixed(2)} Mbps`;
  if (/Ms$/.test(key)) return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value.toFixed(1)} ms`;
  return Math.round(value).toLocaleString();
}
export function findings(report) {
  const m = report.metrics,
    output = [];
  if (report.status !== 'complete') output.push('This run is incomplete or has errors. Use its successful steps; missing values are not zero.');
  if (m.authMs > 500) output.push('Session verification was slow on the server. Correlate the session request ID and authentication queries before changing compute capacity.');
  if (m.latencyMedianMs > 250) output.push('API round trips were elevated. Repeat on another connection and compare the same region/device before attributing the delay to server load.');
  if (m.downloadMbps > 0 && m.downloadMbps < 10) output.push('This small download probe was slow. Repeat under similar conditions; large case delivery may benefit from binary storage downloads and smaller payloads.');
  if (m.meshBodyJsonMs > 5000) output.push('Mesh response reading and JSON processing took several seconds. Compare network probe throughput and the same case on another connection.');
  if (m.longestTaskMs > 200) output.push('A long main-thread task was observed. The device may feel unresponsive while parsing or preparing meshes.');
  if (m.dbWaitMs > 500) output.push('Main database pool waiting was elevated for the measured request. Correlate its request ID with server diagnostics.');
  if (m.dbQueryMs > 1000) output.push('Database work took over a second for the measured response. Compare with transfer time before changing server resources.');
  if (m.analysisErrors > 0) output.push('Some analysis requests failed even though the scan could be displayed.');
  if (!report.environment.longTasksSupported) output.push('This browser does not expose long-task measurements.');
  if (!report.environment.memorySupported) output.push('This browser does not expose JavaScript heap measurements.');
  if (!output.length) output.push('Run completed. Compare repeated runs for the same case and protocol across devices and connections.');
  return output;
}
export function filterRuns(rows, {
  kind = 'all',
  connection = 'all',
  device = 'all',
  caseRef = 'all',
  days = 30
} = {}, now = Date.now()) {
  return rows.filter(row => {
    const r = row.report,
      date = Date.parse(row.createdAt || r.endedAt);
    return (kind === 'all' || r.kind === kind) && (connection === 'all' || r.environment.connectionType === connection) && (device === 'all' || r.environment.deviceClass === device) && (caseRef === 'all' || String(r.caseIntID) === caseRef) && Number.isFinite(date) && date >= now - days * 86400000;
  });
}
export function dashboardSummary(rows) {
  const completedRows = rows.filter(row => row.report.status === 'complete');
  const complete = completedRows.filter(row => !row.report.comparison?.warmup && row.report.comparison?.variant !== 'before');
  const pick = key => median(complete.map(row => row.report.metrics[key]));
  return {
    count: rows.length,
    complete: completedRows.length,
    issueCount: rows.length - completedRows.length,
    devices: new Set(rows.map(row => `${row.report.environment.os}/${row.report.environment.deviceClass}`)).size,
    latencyMedianMs: pick('latencyMedianMs'),
    downloadMbps: pick('downloadMbps'),
    pageToFirstScanMs: pick('pageToFirstScanMs')
  };
}
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[c]);
export function reportHTML(report) {
  const e = escapeHTML,
    env = report.environment;
  const rows = Object.entries(METRIC_LABELS).map(([key, label]) => `<tr><th>${e(label)}</th><td>${e(formatMetric(key, report.metrics[key]))}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartRPD diagnostic report</title><style>body{font:15px/1.6 system-ui;max-width:920px;margin:32px auto;padding:0 20px;color:#17212b}h1{color:#25735f}table{border-collapse:collapse;width:100%}td,th{padding:9px;border-bottom:1px solid #ddd;text-align:left}th{width:65%}small{color:#555}@media print{body{margin:0}}</style><h1>SmartRPD diagnostic report</h1><p>${report.comparison ? `Comparison ${e(report.comparison.groupId)} · ${e(report.comparison.variant)} · ${report.comparison.warmup ? 'warm-up' : `pair ${e(report.comparison.pairIndex)}`}<br>` : ''}Run ${e(report.runId)} · ${e(report.status)} · ${e(report.failureCode || 'NONE')} · ${e(report.endedAt)}</p><p>${e(env.browser)} ${e(env.browserMajor ?? '')} · ${e(env.os)} · ${e(env.deviceClass)} · ${e(env.connectionType)}<br>Viewport ${e(env.viewportWidth ?? 'unavailable')} × ${e(env.viewportHeight ?? 'unavailable')}<br>${report.caseIntID ? `Case reference #${e(report.caseIntID)} · ${e(report.meshSource)} mesh source` : 'Network-only test'}</p><table><tbody>${rows}</tbody></table><h2>Observations</h2><ul>${findings(report).map(s => `<li>${e(s)}</li>`).join('')}</ul><h2>Measured steps</h2><table><thead><tr><th>Step</th><th>Status</th><th>Duration</th><th>Request ID</th></tr></thead><tbody>${report.steps.map(s => `<tr><td>${e(s.stage)}</td><td>${e(s.status)}</td><td>${e(formatMetric('durationMs', s.durationMs))}</td><td>${e(s.requestId || '—')}</td></tr>`).join('')}</tbody></table><p><small>Protocol ${e(report.schemaVersion)}. ${report.comparison ? 'Frontend A/B sample; synthetic transfer probes omitted. Both viewer variants use the same current API.' : 'Three small API round trips, a 1 MiB download and a 256 KiB synthetic upload.'} Upload throughput includes round-trip/server time. Case timing uses the actual viewer. First-scan timing starts at the scan button; viewer-open timing also includes startup. Mesh preparation combines decode, parsing and scene setup; mesh response read includes JSON parsing. Main DB spans are included in server time and stages can overlap. Network estimates are application-path samples, not a general internet speed certification. No patient names, mesh data, credentials, raw user-agent or IP addresses are included. Browser capabilities may be unavailable. These client-reported results are not independently verified service-level measurements. Use your browser's Print command to save as PDF.</small></p></html>`;
}
function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function reportsCSV(rows) {
  const keys = ['latencyMedianMs', 'downloadMbps', 'uploadRoundTripMbps', 'caseBytes', 'viewerStartupMs', 'pageToFirstScanMs', 'firstScanMs', 'meshPrepareMs', 'analysisReadyMs', 'dbWaitMs', 'dbQueryMs', 'longestTaskMs', 'heapBytes'];
  const header = ['comparisonGroup','variant','pair','warmup','runId', 'createdAt', 'submittedBy', 'kind', 'status', 'browser', 'os', 'device', 'connection', 'caseReference', ...keys];
  const records = rows.map(({
    report: r,
    createdAt,
    submittedBy
  }) => [r.comparison?.groupId,r.comparison?.variant,r.comparison?.pairIndex,r.comparison?.warmup,r.runId, createdAt, submittedBy, r.kind, r.status, r.environment.browser, r.environment.os, r.environment.deviceClass, r.environment.connectionType, r.caseIntID, ...keys.map(k => r.metrics[k])]);
  return '\uFEFF' + [header, ...records].map(row => row.map(csvCell).join(',')).join('\r\n');
}
