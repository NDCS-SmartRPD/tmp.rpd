/**
 * @jest-environment jsdom
 *
 * Cross-tab sync for the case status (src/js/2D/caseNote.js). The case list opens
 * the 2D page in its own tab, and returning only refocuses the list, so a status
 * set on the 2D page reaches the list through localStorage and a `storage` event.
 */
import { jest } from "@jest/globals";
import { publishCaseStatus, updateCaseStatus, watchCaseStatus } from "../src/js/2D/caseNote.js";
import { API_BASE } from "../src/js/shared/api.js";

const KEY = (id) => `caseStatus:${id}`;
const GETALL_URL = `${API_BASE}/additionalcasedetails/getall`;
const WRITE_URL = `${API_BASE}/additionalcasedetails`;

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

function stubFetch({ getAll = jsonResponse([]), write = jsonResponse({ ok: true }) } = {}) {
  global.fetch = jest.fn(async (url) => {
    if (String(url) === GETALL_URL) return getAll;
    if (String(url) === WRITE_URL) return write;
    if (String(url).endsWith("/case/activity/details")) {
      return { ...jsonResponse(null, 404), headers: { get: () => "text/html" } };
    }
    return jsonResponse({}, 404);
  });
}

// A `storage` event never fires in the tab that wrote the key, so the listener
// side is driven with the event the browser would have delivered.
function deliver(key, newValue) {
  window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
}

const unsubscribes = [];
function watch() {
  const seen = [];
  unsubscribes.push(watchCaseStatus((id, status) => seen.push([id, status])));
  return seen;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("loggedInUser", JSON.stringify({ uuid: "user-uuid-123" }));
  // The unstubbed casehistory side-write 404s, and logs a warning saying so.
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  unsubscribes.splice(0).forEach((stop) => stop());
  delete global.fetch;
  localStorage.clear();
  jest.restoreAllMocks();
});

describe("publishCaseStatus / watchCaseStatus", () => {
  test("a published status is readable as the announced value", () => {
    publishCaseStatus(2967, "2D design drafted");
    expect(JSON.parse(localStorage.getItem(KEY(2967))).status).toBe("2D design drafted");
  });

  test("the watcher reports the case as a number, with the status as stored", () => {
    const seen = watch();
    deliver(KEY(2967), JSON.stringify({ status: "2D design drafted", at: 1 }));
    expect(seen).toEqual([[2967, "2D design drafted"]]);
  });

  test("N/A arrives as an empty string — clearing must propagate", () => {
    const seen = watch();
    deliver(KEY(2967), JSON.stringify({ status: "", at: 1 }));
    expect(seen).toEqual([[2967, ""]]);
  });

  test("other keys and malformed or status-less payloads are ignored, not thrown on", () => {
    const seen = watch();
    deliver("caseComment:2967", JSON.stringify({ text: "note", at: 1 }));
    deliver(KEY(2967), "not json");
    deliver(KEY(2967), "null");
    deliver(KEY(2967), JSON.stringify({ at: 1 }));
    deliver(KEY(2967), null); // the key being removed
    expect(seen).toEqual([]);
  });

  test("unsubscribing stops delivery", () => {
    const seen = [];
    const stop = watchCaseStatus((id, status) => seen.push([id, status]));
    stop();
    deliver(KEY(2967), JSON.stringify({ status: "Completed", at: 1 }));
    expect(seen).toEqual([]);
  });
});

describe("updateCaseStatus", () => {
  test("a stored status is announced to the case list tab", async () => {
    stubFetch();
    await expect(updateCaseStatus(3111, "2D design approved")).resolves.toBe(true);
    expect(JSON.parse(localStorage.getItem(KEY(3111))).status).toBe("2D design approved");
  });

  test("a failed write announces nothing", async () => {
    stubFetch({ write: jsonResponse({}, 500) });
    await expect(updateCaseStatus(3111, "2D design approved")).resolves.toBe(false);
    expect(localStorage.getItem(KEY(3111))).toBeNull();
  });
});
