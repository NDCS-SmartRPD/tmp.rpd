// Local, bounded diagnostics. No request bodies, credentials, filenames, or case IDs.
const localEntries = [];
const responses = new WeakMap();
const now = () => performance.now();
const round = (value) => Number(value.toFixed(2));

export function recordTiming(stage, durationMs, details = {}) {
  // Native page modules and the webpack viewer have separate module instances.
  // Share their bounded buffer so one cannot overwrite the other's diagnostics.
  const entries = typeof window === "undefined"
    ? localEntries : (window.smartrpdPerformance ||= []);
  const entry = { stage, durationMs: round(durationMs), ...details };
  entries.push(entry);
  if (entries.length > 200) entries.shift();
  if (typeof window !== "undefined") {
    window.smartrpdPerformance = entries;
    if (window.SMARTRPD_TIMING_LOGS === true) console.debug("[performance]", entry);
  }
  return entry;
}

export function startTiming(stage) {
  const started = now();
  return (details) => recordTiming(stage, now() - started, details);
}

function endpointOf(input) {
  try {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url,
      typeof location === "undefined" ? "http://localhost" : location.href);
    return `${url.origin}${url.pathname.replace(/\/\d+(?=\/|$)/g, "/:id")}`;
  } catch { return "unknown"; }
}

// Resolve fetch at call time so case-access guards and share-token injection
// remain in force. Do not install another global fetch wrapper.
export async function timedFetch(input, options) {
  const started = now();
  const endpoint = endpointOf(input);
  try {
    const response = await globalThis.fetch(input, options);
    const headersAt = now();
    const details = {
      endpoint, status: response.status,
      requestId: response.headers?.get("X-Request-ID") || null,
      serverTiming: response.headers?.get("Server-Timing") || null,
    };
    responses.set(response, { started, headersAt, details });
    recordTiming("api.headers", headersAt - started, details);
    return response;
  } catch (error) {
    recordTiming("api.network-error", now() - started, { endpoint });
    throw error;
  }
}

// response.json() includes both remaining body transfer and JSON parsing. Keep
// them together here: cloning the body to separate them doubles peak STL memory.
// `source` retains request correlation when a viewer reads through a progress stream.
export async function readTimedJson(response, source = response) {
  const started = now();
  const request = responses.get(source);
  let ok = false;
  try {
    const data = await response.json();
    ok = true;
    return data;
  } finally {
    const ended = now();
    recordTiming("api.body-json", ended - started, {
      ...request?.details, ok,
      ...(request ? { totalMs: round(ended - request.started) } : {}),
    });
  }
}
