import { median, round, newRunId, formatMetric, METRIC_LABELS } from './networkDiagnostics.js';
import { COMPARISON_PROTOCOL, VIEWER_SNAPSHOTS } from './diagnosticSnapshots.js';
export const COMPARISON_METRICS = ['pageToFirstScanMs', 'firstScanMs', 'analysisReadyMs', 'viewerStartupMs', 'meshHeadersMs', 'meshBodyJsonMs', 'meshPrepareMs', 'longestTaskMs', 'heapBytes'];
export function comparisonPlan(pairs = 3, warmup = true) {
  if (![2, 3, 5].includes(pairs)) throw Error('Choose 2, 3 or 5 pairs');
  const plan = [];
  for (let pair = warmup ? 0 : 1; pair <= pairs; pair++) for (const variant of pair > 0 && pair % 2 === 0 ? ['current', 'before'] : ['before', 'current']) plan.push({
    variant,
    pairIndex: pair,
    warmup: pair === 0,
    sampleIndex: plan.length + 1
  });
  return plan;
}
export function comparisonSummary(reports) {
  const samples = reports.filter(r => r.comparison).sort((a, b) => a.comparison.sampleIndex - b.comparison.sampleIndex),
    first = samples[0];
  if (!first) return {
    pairs: 0,
    requested: 0,
    metrics: [],
    rejected: 0,
    samples: []
  };
  const meta = first.comparison,
    groups = new Map();
  let rejected = 0;
  for (const r of samples) {
    const c = r.comparison;
    if (c.groupId !== meta.groupId || c.protocol !== meta.protocol || c.beforeRevision !== meta.beforeRevision || c.currentRevision !== meta.currentRevision || r.caseIntID !== first.caseIntID) continue;
    if (c.warmup) continue;
    const pair = groups.get(c.pairIndex) || {};
    if (pair[c.variant]) pair.duplicate = true;
    pair[c.variant] = r;
    groups.set(c.pairIndex, pair);
  }
  const matched = [];
  for (const pair of groups.values()) {
    const a = pair.before,
      b = pair.current;
    if (pair.duplicate || !a || !b || a.status !== 'complete' || b.status !== 'complete' || !a.caseVersion || a.caseVersion !== b.caseVersion || a.caseVersion !== first.caseVersion || a.meshSource !== b.meshSource || a.meshSource === 'unknown' || ['viewportWidth', 'viewportHeight', 'pixelRatio', 'browser', 'browserMajor', 'os', 'deviceClass'].some(k => (a.environment[k] ?? null) !== (b.environment[k] ?? null)) || ['viewerWidth', 'viewerHeight'].some(k => (a.metrics[k] ?? null) !== (b.metrics[k] ?? null))) {
      rejected++;
      continue;
    }
    matched.push(pair);
  }
  const metrics = COMPARISON_METRICS.map(key => {
    const values = matched.filter(p => Number.isFinite(p.before.metrics[key]) && Number.isFinite(p.current.metrics[key]));
    const before = median(values.map(p => p.before.metrics[key])),
      current = median(values.map(p => p.current.metrics[key]));
    return {
      key,
      label: METRIC_LABELS[key],
      count: values.length,
      before: round(before),
      current: round(current),
      saved: round(median(values.map(p => p.before.metrics[key] - p.current.metrics[key]))),
      improvement: round(median(values.filter(p => p.before.metrics[key] > 0).map(p => 100 * (p.before.metrics[key] - p.current.metrics[key]) / p.before.metrics[key])))
    };
  });
  return {
    groupId: meta.groupId,
    caseIntID: first.caseIntID,
    caseVersion: first.caseVersion,
    pairs: matched.length,
    requested: meta.pairsRequested,
    rejected,
    warmups: samples.filter(r => r.comparison.warmup).length,
    metrics,
    samples,
    meta
  };
}
export function improvementLabel(value, key) {
  if (!Number.isFinite(value)) return 'Unavailable';
  const bytes = /Bytes$/.test(key || '');
  return value > 0 ? `${value.toFixed(1)}% ${bytes ? 'less' : 'faster'}` : value < 0 ? `${Math.abs(value).toFixed(1)}% ${bytes ? 'more' : 'slower'}` : 'No change';
}
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
})[c]);
export function comparisonHTML(reports) {
  const s = comparisonSummary(reports),
    e = escape;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartRPD Before / Current comparison</title><style>body{font:15px/1.6 system-ui;max-width:1080px;margin:32px auto;padding:0 18px;color:#17212b}table{border-collapse:collapse;width:100%}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}h1{color:#25735f}</style><h1>Before / Current comparison</h1><p>Case #${e(s.caseIntID)} · Group ${e(s.groupId)}<br>${s.pairs} matched complete pairs / ${s.requested} requested; ${s.warmups} warm-up samples excluded; ${s.rejected} incomplete, duplicate or changed-workload pairs excluded.</p><p>Before ${e(s.meta?.beforeRevision)}<br>Current ${e(s.meta?.currentRevision)}</p><p><strong>Frontend-only comparison against the same current API.</strong> This does not measure historical API/database pooling improvements. Before is an archived viewer with observation-only paint hooks; both use current permission checks.</p><table><thead><tr><th>Measurement</th><th>Pairs</th><th>Before median</th><th>Current median</th><th>Median paired saving</th><th>Median paired change</th></tr></thead><tbody>${s.metrics.map(m => `<tr><td>${e(m.label)}</td><td>${m.count}</td><td>${e(formatMetric(m.key, m.before))}</td><td>${e(formatMetric(m.key, m.current))}</td><td>${e(m.saved == null ? 'Unavailable' : `${m.saved < 0 ? '-' : ''}${formatMetric(m.key, Math.abs(m.saved))}`)}</td><td>${e(improvementLabel(m.improvement, m.key))}</td></tr>`).join('')}</tbody></table><p>Positive change means Current took less time (or used less heap). Regressions are shown as slower, not hidden. Percentages are medians of paired changes, not ratios of medians. Small samples are descriptive and do not establish statistical significance. Browser-managed HTTP, OS and server caches are not forcibly cleared. Each sample uses a new iframe, and order alternates. Warm-ups, if enabled, are saved but excluded. Comparison runs omit synthetic transfer probes to focus on case loading.</p><h2>Raw samples</h2><table><thead><tr><th>Pair</th><th>Variant</th><th>Status</th><th>Viewer open to scan</th><th>Run ID</th></tr></thead><tbody>${s.samples.map(r => `<tr><td>${r.comparison.warmup ? 'Warm-up' : e(r.comparison.pairIndex)}</td><td>${e(r.comparison.variant)}</td><td>${e(r.status)}</td><td>${e(formatMetric('pageToFirstScanMs', r.metrics.pageToFirstScanMs))}</td><td>${e(r.runId)}</td></tr>`).join('')}</tbody></table><p>Client-reported measurements. Original manifest sizes can differ from parameterisation meshes. Missing metrics are unavailable. Print this report to save PDF.</p></html>`;
}
export async function runComparison({
  client,
  caseIntID,
  pairs = 3,
  warmup = true,
  signal,
  connectionType,
  runSample,
  onSample = () => {},
  onProgress = () => {},
  pauseMs = 1000
}) {
  const plan = comparisonPlan(pairs, warmup),
    groupId = newRunId(),
    reports = [];
  let version = null;
  for (const item of plan) {
    if (signal.aborted) break;
    onProgress(`${item.warmup ? 'Warm-up' : `Pair ${item.pairIndex}/${pairs}`} · ${item.variant}`);
    const comparison = {
      protocol: COMPARISON_PROTOCOL,
      groupId,
      ...item,
      pairsRequested: pairs,
      beforeRevision: VIEWER_SNAPSHOTS.before.revision,
      currentRevision: VIEWER_SNAPSHOTS.current.revision,
      cachePolicy: 'browser-managed'
    };
    const report = await runSample({
      client,
      kind: 'case',
      caseIntID,
      connectionType,
      signal,
      comparison
    });
    reports.push(report);
    await onSample(report);
    if (!version) version = report.caseVersion;
    if (report.status !== 'complete' || !report.caseVersion || report.caseVersion !== version) break;
    if (pauseMs && !signal.aborted) await new Promise(resolve => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, pauseMs);
      signal.addEventListener('abort', done, {
        once: true
      });
      if (signal.aborted) done();
    });
  }
  return reports;
}
