/** @jest-environment jsdom */
import { timedFetch, readTimedJson, recordTiming } from "../src/js/shared/performanceTiming.js";
import { uploadWithProgress } from "../src/js/shared/api.js";

afterEach(() => {
  jest.restoreAllMocks();
  delete window.SMARTRPD_TIMING_LOGS;
  delete window.__caseAccess;
});

test("timed fetch uses the current access guard and preserves request and response identity", async () => {
  const response = { status: 200, headers: { get: name => name === "X-Request-ID" ? "request-1" : "app;dur=12" }, json: async () => [{ data: "original-base64" }] };
  const options = { method: "POST", headers: { Authorization: "Bearer private" }, body: "private case data" };
  globalThis.fetch = jest.fn().mockResolvedValue(response);
  const result = await timedFetch("https://api.example.com/case/get/123?token=secret#share=private", options);
  expect(result).toBe(response);
  expect(globalThis.fetch).toHaveBeenCalledWith("https://api.example.com/case/get/123?token=secret#share=private", options);
  expect(await readTimedJson(result)).toEqual([{ data: "original-base64" }]);
  const logs = window.smartrpdPerformance.slice(-2);
  expect(logs.map(e => e.stage)).toEqual(["api.headers", "api.body-json"]);
  expect(logs[0].endpoint).toBe("https://api.example.com/case/get/:id");
  expect(logs[1].requestId).toBe("request-1");
  expect(JSON.stringify(logs)).not.toMatch(/secret|private|original-base64/);
});

test("access rejection is propagated without reading or retrying the request", async () => {
  const error = new Error("Case access is no longer available");
  globalThis.fetch = jest.fn().mockRejectedValue(error);
  await expect(timedFetch("https://api.example.com/stl/get", {})).rejects.toBe(error);
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  expect(window.smartrpdPerformance.at(-1).stage).toBe("api.network-error");
});

test("body failures remain failures and stream responses retain original request timing", async () => {
  const original = { status: 200, headers: { get: () => null } };
  globalThis.fetch = jest.fn().mockResolvedValue(original);
  await timedFetch("https://api.example.com/stl/get");
  const error = new Error("invalid JSON");
  await expect(readTimedJson({ json: async () => { throw error; } }, original)).rejects.toBe(error);
  expect(window.smartrpdPerformance.at(-1)).toMatchObject({ stage: "api.body-json", ok: false, endpoint: "https://api.example.com/stl/get" });
});

test("timings stay bounded during long sessions", () => {
  for (let i = 0; i < 250; i++) recordTiming("mesh.parse", i);
  expect(window.smartrpdPerformance).toHaveLength(200);
  expect(window.smartrpdPerformance.at(-1).durationMs).toBe(249);
});

test("native modules and the viewer append to the same browser buffer", () => {
  const shared = [{ stage: "viewer.mesh", durationMs: 1 }];
  window.smartrpdPerformance = shared;
  recordTiming("api.headers", 2);
  expect(window.smartrpdPerformance).toBe(shared);
  expect(shared.map(e => e.stage)).toEqual(["viewer.mesh", "api.headers"]);
});

test("upload instrumentation preserves payload, progress, and response text", async () => {
  const xhr = {
    upload: {}, open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn(),
    status: 200, responseText: '{"successful":true}', getResponseHeader: () => null,
  };
  jest.spyOn(globalThis, "XMLHttpRequest").mockImplementation(() => xhr);
  const progress = jest.fn();
  const payload = '[{"uuid":"private-user"},{"data":"private-base64"}]';
  const upload = uploadWithProgress("/stl", payload, progress);
  expect(xhr.send).toHaveBeenCalledWith(payload);
  xhr.upload.onprogress({ lengthComputable: true, loaded: 5, total: 10 });
  expect(progress).toHaveBeenCalledWith(0.5);
  xhr.upload.onload();
  xhr.onload();
  expect(await upload).toBe(xhr.responseText);
  expect(window.smartrpdPerformance.slice(-2).map(e => e.stage)).toEqual(["api.upload-body", "api.upload-total"]);
  expect(JSON.stringify(window.smartrpdPerformance.slice(-2))).not.toMatch(/private-user|private-base64/);
});

test("share sessions still reject uploads before creating a request", async () => {
  const create = jest.spyOn(globalThis, "XMLHttpRequest");
  window.__caseAccess = { principalType: "share" };
  await expect(uploadWithProgress("/stl", "data")).rejects.toThrow("not allowed");
  expect(create).not.toHaveBeenCalled();
});
