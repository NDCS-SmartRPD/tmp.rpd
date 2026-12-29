import { comparisonPlan, comparisonSummary, comparisonHTML, improvementLabel, runComparison } from '../shared/networkComparison.js';
import { getLoggedInUser } from '../shared/api.js';
import { lol } from '../shared/crypt.js';
import { METRIC_LABELS, dashboardSummary, filterRuns, findings, formatMetric, newRunId, reportHTML, reportsCSV } from '../shared/networkDiagnostics.js';
import { DiagnosticError, makeDiagnosticsClient, runDiagnostics } from '../shared/networkDiagnosticsClient.js';
const $ = id => document.getElementById(id);
const el = (tag, text = '', className = '') => {
  const n = document.createElement(tag);
  n.textContent = text;
  if (className) n.className = className;
  return n;
};
let client,
  owner,
  isAdmin = false,
  active = null,
  current = null,
  rows = [],
  historySerial = 0,
  manifestSerial = 0;
let comparisonReports = [],
  unsavedComparison = [];
const sameUser = () => owner && getLoggedInUser()?.uuid === owner;
function gate(message, login = false) {
  active?.abort('CANCELLED');
  $('ndApp').hidden = true;
  $('ndGate').hidden = false;
  $('ndGate').replaceChildren(el('p', message));
  rows = [];
  current = null;
  comparisonReports = [];
  unsavedComparison = [];
  $('ndFrameHost').replaceChildren();
  if (login) {
    sessionStorage.setItem('postLoginRedirect', location.href);
    const a = el('a', 'Sign in');
    a.href = '../../index.html';
    $('ndGate').append(a);
  }
}
function table(headers, data) {
  const t = el('table'),
    head = el('thead'),
    tr = el('tr');
  headers.forEach(h => tr.append(el('th', h)));
  head.append(tr);
  t.append(head);
  const b = el('tbody');
  data.forEach(values => {
    const row = el('tr');
    values.forEach(value => {
      const cell = el('td');
      cell.append(value instanceof Node ? value : document.createTextNode(String(value ?? '—')));
      row.append(cell);
    });
    b.append(row);
  });
  t.append(b);
  return t;
}
function cards(target, values) {
  $(target).replaceChildren(...values.map(([label, value]) => {
    const c = el('div', '', 'nd-card');
    c.append(el('div', label, 'nd-card-label'), el('div', value, 'nd-card-value'));
    return c;
  }));
}
function download(content, type, name, open = false) {
  const url = URL.createObjectURL(new Blob([content], {
    type
  }));
  const a = el('a');
  a.href = url;
  if (open) {
    a.target = '_blank';
    a.rel = 'noopener';
  } else a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function showReport(report, saved = false) {
  current = report;
  $('ndResult').hidden = false;
  $('ndResultMeta').textContent = `${new Date(report.endedAt).toLocaleString()} · ${report.kind === 'case' ? `Case #${report.caseIntID} · ${report.meshSource}` : 'Network check'} · ${report.runId}`;
  $('ndResultStatus').textContent = report.status;
  $('ndResultStatus').className = `nd-badge ${report.status === 'complete' ? '' : 'is-issue'}`;
  cards('ndResultCards', [['API round trip', formatMetric('latencyMedianMs', report.metrics.latencyMedianMs)], ['Download probe', formatMetric('downloadMbps', report.metrics.downloadMbps)], ['Viewer open to scan', formatMetric('pageToFirstScanMs', report.metrics.pageToFirstScanMs)], ['Longest task', formatMetric('longestTaskMs', report.metrics.longestTaskMs)]]);
  $('ndFindings').replaceChildren(...findings(report).map(x => el('li', x)));
  $('ndPhaseBars').replaceChildren(...report.steps.map(s => {
    const row = el('div', '', 'nd-phase'),
      track = el('div', '', 'nd-phase-track'),
      fill = el('div', '', 'nd-phase-fill');
    fill.style.width = `${Math.min(100, Math.max(1, s.durationMs / Math.max(1, report.durationMs) * 100))}%`;
    track.append(fill);
    row.append(el('span', `${s.stage} · ${s.status}`), track, el('span', formatMetric('durationMs', s.durationMs), 'nd-phase-value'));
    return row;
  }));
  $('ndDetails').replaceChildren(table(['Measurement', 'Value'], [...Object.entries(METRIC_LABELS).map(([k, v]) => [v, formatMetric(k, report.metrics[k])]), ...Object.entries(report.environment).map(([k, v]) => [k, v ?? 'Unavailable'])]));
  $('ndSaveState').textContent = saved ? 'Loaded from central history.' : '';
  $('ndRetrySave').hidden = true;
}
async function save(report) {
  $('ndRetrySave').hidden = true;
  $('ndSaveState').textContent = 'Saving to your central history…';
  try {
    await client.save(report);
    if (!sameUser()) return;
    $('ndSaveState').textContent = 'Saved to your central history.';
    await loadHistory();
  } catch (e) {
    if (!sameUser()) return;
    if (e.status === 401) return gate('Your session expired. Sign in again.', true);
    $('ndSaveState').textContent = e.status === 403 ? 'Case access changed. This report was not saved; local export remains available.' : 'Central save failed. You can export this report or retry.';
    $('ndRetrySave').hidden = false;
  }
}
function filtered() {
  return filterRuns(rows, {
    kind: $('ndFilterKind').value,
    device: $('ndFilterDevice').value,
    connection: $('ndFilterConnection').value,
    caseRef: $('ndFilterCase').value,
    days: Number($('ndFilterDays').value)
  });
}
function renderDashboard() {
  const list = filtered(),
    s = dashboardSummary(list);
  cards('ndDashboardCards', [['Recorded runs', `${s.count} (${s.complete} complete)`], ['Median API round trip', formatMetric('latencyMedianMs', s.latencyMedianMs)], ['Median download', formatMetric('downloadMbps', s.downloadMbps)], ['Median viewer open to scan', formatMetric('pageToFirstScanMs', s.pageToFirstScanMs)]]);
  $('ndCSV').disabled = !list.length;
  $('ndHistory').replaceChildren(table(['When', 'User', 'Test / case', 'Device / connection', 'Status', 'Report'], list.map(r => {
    const b = el('button', 'View report', 'nd-button');
    b.type = 'button';
    b.onclick = () => showReport(r.report, true);
    return [new Date(r.createdAt).toLocaleString(), r.submittedBy, r.report.caseIntID ? `Case #${r.report.caseIntID}${r.report.comparison ? ` · ${r.report.comparison.variant} · ${r.report.comparison.warmup ? 'warm-up' : `pair ${r.report.comparison.pairIndex}`}` : ''}` : 'Network', `${r.report.environment.browser} / ${r.report.environment.deviceClass} / ${r.report.environment.connectionType}`, r.report.status, b];
  })));
  const comparisons = new Map();
  for (const row of list) {
    const id = row.report.comparison?.groupId;
    if (id) {
      const key = `${row.ownerScope || row.submittedBy}\0${id}`;
      if (!comparisons.has(key)) comparisons.set(key, {
        reports: [],
        submittedBy: row.submittedBy
      });
      comparisons.get(key).reports.push(row.report);
    }
  }
  $('ndABHistory').replaceChildren(comparisons.size ? table(['User', 'Case', 'Matched pairs', 'Versions', 'Report'], [...comparisons.values()].map(({
    reports,
    submittedBy
  }) => {
    const summary = comparisonSummary(reports),
      button = el('button', 'View comparison', 'nd-button');
    button.type = 'button';
    button.onclick = () => {
      if (active) return;
      comparisonReports = reports;
      unsavedComparison = [];
      renderAB('Loaded from central history. A bounded history window may omit older samples.');
    };
    return [submittedBy, `Case #${summary.caseIntID}`, `${summary.pairs} / ${summary.requested}`, `${summary.meta.beforeRevision.slice(0, 7)} / ${summary.meta.currentRevision.slice(0, 7)}`, button];
  })) : el('p', 'No saved comparisons in this history window.', 'nd-help'));
  const groups = new Map();
  for (const row of list) {
    const r = row.report,
      key = `${r.caseIntID ? `Case #${r.caseIntID} (${formatMetric('caseBytes', r.metrics.caseBytes)})` : 'Network'} · ${r.environment.browser} / ${r.environment.deviceClass} / ${r.environment.connectionType}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  $('ndComparison').replaceChildren(table(['Case / device / connection', 'Complete / total', 'Median download', 'Median viewer open to scan'], [...groups].map(([key, group]) => {
    const a = dashboardSummary(group);
    return [key, `${a.complete} / ${a.count}`, formatMetric('downloadMbps', a.downloadMbps), formatMetric('pageToFirstScanMs', a.pageToFirstScanMs)];
  })));
}
async function loadHistory() {
  const serial = ++historySerial;
  $('ndHistoryState').textContent = 'Loading history…';
  try {
    const result = await client.history($('ndScope').value);
    if (serial !== historySerial || !sameUser()) return;
    rows = result.value.rows || [];
    const previous = $('ndFilterCase').value;
    $('ndFilterCase').replaceChildren(new Option('All cases', 'all'), ...[...new Set(rows.map(r => r.report.caseIntID).filter(Boolean))].map(id => new Option(`Case #${id}`, String(id))));
    if ([...$('ndFilterCase').options].some(o => o.value === previous)) $('ndFilterCase').value = previous;
    renderDashboard();
    $('ndHistoryState').textContent = `${rows.length} recent runs in the last 30 days.${result.value.truncated ? ' Showing the newest 200; use exports to retain samples.' : ''}${rows.length ? '' : ' Run a test to record your first result.'}`;
  } catch (e) {
    if (!sameUser()) return;
    if (e.status === 401) return gate('Your session expired.', true);
    rows = [];
    renderDashboard();
    if (e.status === 403) {
      $('ndScope').value = 'mine';
      $('ndScopeLabel').hidden = true;
    }
    $('ndHistoryState').textContent = 'History is unavailable. Try Refresh.';
  }
}
async function loadCases() {
  if ($('ndCase').options.length > 1) return;
  $('ndEstimate').textContent = 'Loading cases you can access…';
  try {
    const cases = await client.cases(isAdmin);
    if (!sameUser()) return;
    for (const c of cases) {
      const id = Number(c.case_int_id ?? c.id);
      if (Number.isSafeInteger(id) && id > 0 && !c.deleted_at && !Number(c.deleted)) $('ndCase').append(new Option(c.case_id || `Case #${id}`, String(id)));
    }
    $('ndCase').disabled = false;
    $('ndEstimate').textContent = cases.length ? 'Select a case to check its file manifest.' : 'No accessible cases are available.';
  } catch (e) {
    $('ndEstimate').textContent = e.status === 404 ? 'No accessible cases are available.' : 'Unable to load case choices. Try refreshing the page.';
  }
}
async function estimate() {
  const serial = ++manifestSerial,
    id = Number($('ndCase').value);
  if (!id) return;
  try {
    const result = await client.manifest(id);
    if (serial !== manifestSerial || !sameUser()) return;
    const bytes = (result.value.files || []).filter(f => f.kind === 'jaw' && f.occupied).reduce((n, f) => n + (f.byteSize || 0), 0);
    $('ndEstimate').textContent = `Original jaw STL size: ${formatMetric('caseBytes', bytes)}. The viewer may use parameterisation meshes and also request analysis. Large cases can use substantial data and memory. Keep this tab visible.`;
  } catch {
    $('ndEstimate').textContent = 'Manifest unavailable. Case permissions will be checked again when testing.';
  }
}
function runViewer({
  caseIntID,
  signal,
  onProgress,
  variant
}) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    let startup = null,
      firstVisible = null;
    const nonce = newRunId(),
      frame = el('iframe');
    frame.title = 'Read-only case loading measurement';
    frame.tabIndex = -1;
    let finished = false;
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', message);
      signal.removeEventListener('abort', abort);
      frame.remove();
      $('ndPreview').hidden = true;
    };
    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      cleanup();
      error ? reject(error) : resolve(value);
    };
    const abort = () => finish(new DiagnosticError('CANCELLED'));
    const message = event => {
      const d = event.data;
      if (event.origin !== location.origin || event.source !== frame.contentWindow || d?.channel !== 'smartrpd-diagnostics' || d.nonce !== nonce) return;
      if (d.type === 'failed') return finish(new DiagnosticError('VIEWER_FAILED'));
      if (d.type === 'progress') {
        if (d.phase === 'loading-scan') startup = performance.now() - started;
        if (d.phase === 'scan-visible') firstVisible = performance.now() - started;
        return onProgress(d.phase);
      }
      if (d.type !== 'complete' || !d.metrics) return;
      const metrics = {};
      for (const k of Object.keys(METRIC_LABELS)) if (d.metrics[k] === null || Number.isFinite(d.metrics[k])) metrics[k] = d.metrics[k];
      if (!(metrics.vertices > 0) || !(metrics.firstScanMs >= 0)) return finish(new DiagnosticError('VIEWER_FAILED'));
      metrics.viewerStartupMs = startup;
      metrics.pageToFirstScanMs = firstVisible;
      finish(null, {
        metrics,
        meshSource: ['stl', 'parameterisation'].includes(d.meshSource) ? d.meshSource : 'unknown'
      });
    };
    const timer = setTimeout(() => finish(new DiagnosticError('TIMEOUT')), 305000);
    window.addEventListener('message', message);
    signal.addEventListener('abort', abort, {
      once: true
    });
    if (signal.aborted) return abort();
    $('ndPreview').hidden = false;
    frame.src = `./ThreeDViewer.html?id=${encodeURIComponent(lol(caseIntID))}&diagnostic=${nonce}${variant ? `&diagnosticVariant=${variant}` : ""}`;
    $('ndFrameHost').replaceChildren(frame);
    frame.scrollIntoView({
      block: 'center',
      behavior: 'auto'
    });
  });
}
$('ndForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (active || !sameUser()) return;
  const kind = $('ndKind').value,
    caseIntID = Number($('ndCase').value);
  if (kind !== 'network' && !caseIntID) {
    $('ndRunState').textContent = 'Choose a case first.';
    return;
  }
  if (kind === 'comparison' && !$('ndABConsent').checked) {
    $('ndRunState').textContent = 'Confirm repeated case loading before starting.';
    return;
  }
  if (document.hidden) {
    $('ndRunState').textContent = 'Keep this tab visible to start.';
    return;
  }
  active = new AbortController();
  $('ndProgressPanel').hidden = false;
  $('ndSteps').replaceChildren();
  $('ndProgress').max = kind === 'case' ? 9 : 6;
  $('ndProgress').value = 0;
  for (const id of ['ndStart', 'ndKind', 'ndConnection', 'ndCase', 'ndABPairs', 'ndABWarmup', 'ndABConsent']) $(id).disabled = true;
  $('ndStop').disabled = false;
  try {
    if (kind === 'comparison') {
      await startAB(caseIntID, active.signal);
      return;
    }
    const report = await runDiagnostics({
      client,
      kind,
      caseIntID,
      connectionType: $('ndConnection').value,
      signal: active.signal,
      runViewer,
      onProgress: phase => {
        $('ndRunState').textContent = phase.replace(/-/g, ' ');
      },
      onStep: step => {
        $('ndSteps').append(el('li', `${step.stage}: ${step.status} (${formatMetric('durationMs', step.durationMs)})`));
        $('ndProgress').value++;
      }
    });
    if (!sameUser()) return;
    showReport(report);
    $('ndRunState').textContent = `Test ${report.status}${report.failureCode === 'NONE' ? '' : ` · ${report.failureCode}`}`;
    if (report.failureCode === 'SESSION_EXPIRED') return gate('Your session expired.', true);
    await save(report);
  } finally {
    active = null;
    $('ndStop').disabled = true;
    for (const id of ['ndStart', 'ndKind', 'ndConnection', 'ndCase', 'ndABPairs', 'ndABWarmup', 'ndABConsent']) $(id).disabled = false;
  }
});
function renderAB(message = '') {
  const summary = comparisonSummary(comparisonReports);
  $('ndABResult').hidden = false;
  $('ndABStatus').textContent = `${summary.pairs} matched complete pairs / ${summary.requested} requested · ${summary.warmups || 0} warm-up samples excluded · ${summary.rejected || 0} excluded pairs. ${message}`;
  const scan = summary.metrics.find(m => m.key === 'pageToFirstScanMs');
  cards('ndABCards', [['Matched pairs', String(summary.pairs)], ['Before · viewer open to scan', formatMetric('pageToFirstScanMs', scan?.before)], ['Current · viewer open to scan', formatMetric('pageToFirstScanMs', scan?.current)], ['Paired median change', improvementLabel(scan?.improvement)]]);
  $('ndABMetrics').replaceChildren(table(['Measurement', 'Pairs', 'Before median', 'Current median', 'Paired saving', 'Paired change'], summary.metrics.map(m => [m.label, m.count, formatMetric(m.key, m.before), formatMetric(m.key, m.current), m.saved == null ? 'Unavailable' : `${m.saved < 0 ? '-' : ''}${formatMetric(m.key, Math.abs(m.saved))}`, improvementLabel(m.improvement, m.key)])));
  $('ndABRetry').hidden = !unsavedComparison.length;
  $('ndABSaveState').textContent = unsavedComparison.length ? `${unsavedComparison.length} sample(s) not saved. Export preserves the current samples; retry when connected.` : 'Samples are saved to your permission-scoped central history.';
}
async function saveABSample(report) {
  try {
    await client.save(report);
  } catch (error) {
    unsavedComparison.push(report);
    if (error.status === 401 || error.status === 403) throw error;
  }
}
async function startAB(caseIntID, signal) {
  comparisonReports = [];
  unsavedComparison = [];
  const pairs = Number($('ndABPairs').value),
    warmup = $('ndABWarmup').checked;
  $('ndProgress').max = comparisonPlan(pairs, warmup).length;
  $('ndProgress').value = 0;
  try {
    await runComparison({
      client,
      caseIntID,
      pairs,
      warmup,
      signal,
      connectionType: $('ndConnection').value,
      onProgress: message => {
        $('ndRunState').textContent = message;
      },
      runSample: options => runDiagnostics({
        ...options,
        runViewer,
        onProgress: phase => {
          $('ndRunState').textContent = `${options.comparison.warmup ? 'Warm-up' : `Pair ${options.comparison.pairIndex}/${pairs}`} · ${options.comparison.variant} · ${phase}`;
        }
      }),
      onSample: async report => {
        if (!sameUser()) return;
        comparisonReports.push(report);
        $('ndProgress').value++;
        $('ndSteps').append(el('li', `${report.comparison.warmup ? 'Warm-up' : `Pair ${report.comparison.pairIndex}`} · ${report.comparison.variant}: ${report.status}`));
        await saveABSample(report);
        renderAB('Running sequential comparisons…');
      }
    });
    if (!sameUser()) return;
    const enough = comparisonSummary(comparisonReports).pairs === pairs;
    const last = comparisonReports.at(-1);
    renderAB(signal.aborted ? 'Stopped; incomplete pairs are excluded.' : enough ? 'Finished; all successful matched pairs are shown.' : `Stopped early: ${last?.failureCode && last.failureCode !== 'NONE' ? last.failureCode : 'incomplete or failed sample'}.`);
    $('ndRunState').textContent = signal.aborted ? 'Comparison cancelled' : enough ? 'Comparison finished' : 'Comparison stopped';
    await loadHistory();
  } catch (error) {
    if (!sameUser()) return;
    if (error.status === 401) return gate('Your session expired.', true);
    renderAB('Stopped because a required permission or save check failed.');
    $('ndRunState').textContent = 'Comparison stopped';
  }
}
$('ndABHTML').onclick = () => download(comparisonHTML(comparisonReports), 'text/html', 'smartrpd-before-current.html');
$('ndABPrint').onclick = () => download(comparisonHTML(comparisonReports), 'text/html', 'smartrpd-before-current.html', true);
$('ndABJSON').onclick = () => download(JSON.stringify({
  summary: comparisonSummary(comparisonReports),
  samples: comparisonReports
}, null, 2), 'application/json', 'smartrpd-before-current.json');
$('ndABRetry').onclick = async () => {
  if (active) return;
  const pending = unsavedComparison;
  unsavedComparison = [];
  for (let index = 0; index < pending.length; index++) {
    try {
      await saveABSample(pending[index]);
    } catch (error) {
      if (error.status === 401) return gate('Your session expired.', true);
      unsavedComparison.push(...pending.slice(index + 1));
      break;
    }
  }
  renderAB();
  await loadHistory();
};
$('ndStop').onclick = () => active?.abort('CANCELLED');
document.addEventListener('visibilitychange', () => {
  if (document.hidden) active?.abort('BACKGROUND_TAB');
});
window.addEventListener('pagehide', () => active?.abort('CANCELLED'));
window.addEventListener('storage', e => {
  if (e.key === 'loggedInUser' && !sameUser()) gate('The signed-in account changed. Reload this page to continue.');
});
$('ndKind').onchange = () => {
  $('ndCaseField').hidden = $('ndKind').value === 'network';
  $('ndABOptions').hidden = $('ndKind').value !== 'comparison';
  if ($('ndKind').value !== 'network') loadCases();
};
$('ndCase').onchange = estimate;
$('ndRefresh').onclick = loadHistory;
$('ndScope').onchange = loadHistory;
for (const id of ['ndFilterKind', 'ndFilterDevice', 'ndFilterConnection', 'ndFilterCase', 'ndFilterDays']) $(id).onchange = renderDashboard;
$('ndHTML').onclick = () => current && download(reportHTML(current), 'text/html', `smartrpd-${current.runId}.html`);
$('ndPrint').onclick = () => current && download(reportHTML(current), 'text/html', 'report.html', true);
$('ndJSON').onclick = () => current && download(JSON.stringify(current, null, 2), 'application/json', `smartrpd-${current.runId}.json`);
$('ndCSV').onclick = () => download(reportsCSV(filtered()), 'text/csv;charset=utf-8', 'smartrpd-diagnostics.csv');
$('ndRetrySave').onclick = () => current && save(current);
async function init() {
  owner = getLoggedInUser()?.uuid;
  if (!owner) return gate('Sign in to run diagnostics and view your history.', true);
  client = makeDiagnosticsClient();
  try {
    const response = await client.session();
    if (response.value?.schemaVersion !== 1) throw new Error('Unavailable');
    if (!sameUser()) return;
    isAdmin = response.value.isAdmin === true;
    $('ndScopeLabel').hidden = !isAdmin;
    $('ndGate').hidden = true;
    $('ndApp').hidden = false;
    await loadHistory();
  } catch (e) {
    gate(e.status === 401 ? 'Your session expired. Sign in again.' : 'Diagnostics are not available on this API yet. Please try again later.', e.status === 401);
  }
}
init();
