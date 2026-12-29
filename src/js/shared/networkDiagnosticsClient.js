import { API_BASE, callerIdentity, getLoggedInUser } from './api.js';
import { DIAGNOSTICS_SCHEMA, environmentSnapshot, median, newRunId, parseServerTiming, round, throughputMbps } from './networkDiagnostics.js';
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export class DiagnosticError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = 'DiagnosticError';
    this.code = code;
    this.status = status;
  }
}
export function failureCode(error, signal) {
  if (signal?.aborted) return ['BACKGROUND_TAB', 'TIMEOUT'].includes(signal.reason) ? signal.reason : 'CANCELLED';
  if (error.status === 401) return 'SESSION_EXPIRED';
  if (error.status === 403) return 'ACCESS_DENIED';
  if (error.status === 404) return 'CASE_UNAVAILABLE';
  if (error.status === 429) return 'RATE_LIMITED';
  if (error.code === 'TIMEOUT' || error.name === 'TimeoutError') return 'TIMEOUT';
  if (error.code === 'CASE_CHANGED') return 'CASE_CHANGED';
  if (error.code === 'VIEWER_FAILED') return 'VIEWER_FAILED';
  return error.status >= 500 ? 'SERVER_ERROR' : 'NETWORK_ERROR';
}
export function makeDiagnosticsClient({
  send = (...args) => globalThis.fetch(...args),
  identity = getLoggedInUser()?.uuid
} = {}) {
  function checkIdentity() {
    if (!identity || getLoggedInUser()?.uuid !== identity) throw new DiagnosticError('SESSION_EXPIRED', 401);
  }
  async function request(path, payload, {
    signal,
    caseIntID,
    binary = false,
    timeoutMs = 30000
  } = {}) {
    checkIdentity();
    if (signal?.aborted) throw new DiagnosticError('CANCELLED');
    const local = new AbortController(),
      abort = () => local.abort(signal.reason || 'CANCELLED');
    signal?.addEventListener('abort', abort, {
      once: true
    });
    const timer = setTimeout(() => local.abort('TIMEOUT'), timeoutMs);
    const body = JSON.stringify([callerIdentity(caseIntID == null ? {} : {
      caseIntID
    }), ...(payload === undefined ? [] : [payload])]);
    const requestBytes = new TextEncoder().encode(body).length;
    const start = performance.now();
    try {
      const response = await send(`${API_BASE}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body,
        signal: local.signal,
        cache: 'no-store'
      });
      const headersAt = performance.now();
      checkIdentity();
      const spans = parseServerTiming(response.headers.get('Server-Timing') || '');
      const id = response.headers.get('X-Request-ID');
      let value,
        bytes = 0;
      if (binary && response.ok) {
        if (response.body?.getReader) {
          const reader = response.body.getReader();
          try {
            for (;;) {
              const next = await reader.read();
              if (next.done) break;
              bytes += next.value.byteLength;
            }
          } finally {
            reader.releaseLock();
          }
        } else bytes = (await response.arrayBuffer()).byteLength;
      } else {
        try {
          value = await response.json();
        } catch {
          value = null;
        }
      }
      const end = performance.now();
      checkIdentity();
      if (!response.ok) throw new DiagnosticError('HTTP_ERROR', response.status);
      return {
        value,
        bytes,
        requestBytes,
        durationMs: round(end - start),
        ttfbMs: round(headersAt - start),
        transferMs: round(end - headersAt),
        ...spans,
        requestId: uuidPattern.test(id || '') ? id : null
      };
    } catch (e) {
      if (local.signal.aborted && !signal?.aborted) throw new DiagnosticError('TIMEOUT');
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
  return {
    request,
    session: options => request('/diagnostics/session', undefined, options),
    history: scope => request('/diagnostics/history', {
      scope
    }),
    save: report => request('/diagnostics/save', report),
    async cases(isAdmin) {
      const response = await request(isAdmin ? '/case/getall' : '/case/user/findall/get', isAdmin ? undefined : {
        uuid: identity
      });
      return Array.isArray(response.value) ? response.value : [];
    },
    async manifest(caseIntID, signal) {
      return request('/files/manifest', undefined, {
        caseIntID,
        signal
      });
    }
  };
}
export async function runDiagnostics({
  client,
  kind = 'network',
  caseIntID = null,
  connectionType = 'unknown',
  signal,
  onStep = () => {},
  onProgress = () => {},
  runViewer,
  comparison = null
}) {
  const report = {
    schemaVersion: DIAGNOSTICS_SCHEMA,
    runId: newRunId(),
    kind,
    status: 'complete',
    startedAt: new Date().toISOString(),
    endedAt: null,
    durationMs: 0,
    caseIntID: kind === 'case' ? caseIntID : null,
    caseVersion: null,
    meshSource: 'unknown',
    environment: environmentSnapshot(connectionType),
    metrics: {},
    steps: [],
    failureCode: 'NONE'
  };
  if (comparison) report.comparison = comparison;
  const start = performance.now();
  async function step(stage, work) {
    if (signal?.aborted) throw new DiagnosticError('CANCELLED');
    onProgress(stage);
    const t = performance.now();
    try {
      const result = await work();
      const entry = {
        stage,
        status: 'passed',
        durationMs: round(performance.now() - t)
      };
      for (const key of ['ttfbMs', 'transferMs', 'bytes', 'serverAppMs', 'dbWaitMs', 'dbQueryMs', 'requestId']) if (result?.[key] != null) entry[key] = result[key];
      report.steps.push(entry);
      onStep(entry);
      return result;
    } catch (error) {
      const entry = {
        stage,
        status: signal?.aborted ? 'cancelled' : 'failed',
        durationMs: round(performance.now() - t)
      };
      report.steps.push(entry);
      onStep(entry);
      throw error;
    }
  }
  try {
    const session = await step('session', () => client.session({
      signal
    }));
    if (session.value?.schemaVersion !== 1) throw new DiagnosticError('INVALID_PROBE');
    report.metrics.authMs = session.value.authMs;
    if (!comparison) {
      const samples = [];
      for (let i = 0; i < 3; i++) {
        const probe = await step('latency', () => client.request('/diagnostics/probe', {
          kind: 'latency'
        }, {
          signal
        }));
        if (probe.value?.ok !== true) throw new DiagnosticError('INVALID_PROBE');
        samples.push(probe.durationMs);
      }
      report.metrics.latencyMedianMs = round(median(samples));
      report.metrics.latencyJitterMs = round(Math.max(...samples) - Math.min(...samples));
      const download = await step('download', () => client.request('/diagnostics/probe', {
        kind: 'download',
        bytes: 1048576
      }, {
        signal,
        binary: true,
        timeoutMs: 120000
      }));
      if (download.bytes !== 1048576) throw new DiagnosticError('INVALID_PROBE_BYTES');
      Object.assign(report.metrics, {
        downloadBytes: download.bytes,
        downloadTtfbMs: download.ttfbMs,
        downloadTransferMs: download.transferMs,
        downloadMbps: throughputMbps(download.bytes, download.transferMs),
        serverAppMs: download.serverAppMs,
        dbWaitMs: download.dbWaitMs,
        dbQueryMs: download.dbQueryMs
      });
      const upload = await step('upload', () => client.request('/diagnostics/upload', {
        data: '0'.repeat(262144)
      }, {
        signal,
        timeoutMs: 60000
      }));
      if (upload.value?.ok !== true || upload.value.receivedBytes !== 262144) throw new DiagnosticError('INVALID_PROBE');
      report.metrics.uploadRequestBytes = upload.requestBytes;
      report.metrics.uploadTotalMs = upload.durationMs;
      report.metrics.uploadRoundTripMbps = throughputMbps(upload.requestBytes, upload.durationMs);
    }
    if (kind === 'case') {
      if (!Number.isSafeInteger(caseIntID) || caseIntID <= 0) throw new DiagnosticError('VIEWER_FAILED');
      await step('case-access', () => client.request('/case/access', undefined, {
        caseIntID,
        signal
      }));
      const manifest = await step('manifest', () => client.manifest(caseIntID, signal));
      if (manifest.value?.schemaVersion !== 1 || !Array.isArray(manifest.value.files)) throw new DiagnosticError('VIEWER_FAILED');
      report.caseVersion = manifest.value.version;
      report.metrics.manifestMs = manifest.durationMs;
      const jaws = manifest.value.files.filter(f => f.kind === 'jaw' && f.occupied);
      report.metrics.caseBytes = jaws.reduce((n, f) => n + (Number.isFinite(f.byteSize) ? f.byteSize : 0), 0);
      report.metrics.caseEncodedBytes = jaws.reduce((n, f) => n + (Number.isFinite(f.encodedBytes) ? f.encodedBytes : 0), 0);
      const result = await step('viewer', () => runViewer({
        caseIntID,
        signal,
        onProgress,
        variant: comparison?.variant
      }));
      Object.assign(report.metrics, result.metrics);
      report.meshSource = result.meshSource || 'unknown';
      if (result.metrics.analysisErrors > 0) report.status = 'partial';
      if (comparison) {
        const finalManifest = await step('manifest', () => client.manifest(caseIntID, signal));
        if (finalManifest.value?.version !== report.caseVersion) {
          report.status = 'partial';
          report.failureCode = 'CASE_CHANGED';
        }
      }
    }
  } catch (error) {
    report.failureCode = failureCode(error, signal);
    report.status = signal?.aborted ? 'cancelled' : 'failed';
  }
  report.durationMs = round(performance.now() - start);
  report.endedAt = new Date(Date.parse(report.startedAt) + report.durationMs).toISOString();
  return report;
}
