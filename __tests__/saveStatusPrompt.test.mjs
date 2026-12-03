/**
 * @jest-environment jsdom
 *
 * Save & Return's status prompt (src/js/2D/saveStatusPrompt.js): the status it
 * suggests after a 2D save, what the dialog resolves to, and the write behind
 * Update, which must reach the case list tab and alert the case's other members.
 */
import { jest } from "@jest/globals";
import {
  applyStatusAfterSave,
  askStatusAfterSave,
  shouldAskStatusAfterSave,
} from "../src/js/2D/saveStatusPrompt.js";
import { API_BASE } from "../src/js/shared/api.js";

const UUID = "user-uuid-123";
const GETALL_URL = `${API_BASE}/additionalcasedetails/getall`;
const WRITE_URL = `${API_BASE}/additionalcasedetails`;
const ROLE_URL = `${API_BASE}/role/all/get`;
const ALERTS_URL = `${API_BASE}/alerts`;

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

// Answers each request from `routes` (keyed by URL), else 404, and records every
// request with its parsed body.
function stubFetch(routes = {}) {
  const calls = [];
  global.fetch = jest.fn(async (url, options) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    if (String(url).endsWith("/case/activity/details")) {
      return { ...jsonResponse(null, 404), headers: { get: () => "text/html" } };
    }
    return routes[String(url)] ?? jsonResponse({}, 404);
  });
  return calls;
}

// One macrotask: everything the stubbed fetches resolve has settled by then.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function dialog() {
  const box = document.querySelector(".app-confirm-box");
  return {
    select: box?.querySelector(".ann-status-prompt-select"),
    current: box?.querySelector(".ann-status-prompt-current"),
    update: box?.querySelector(".app-confirm-ok"),
    notNow: box?.querySelector(".app-confirm-cancel"),
  };
}

// Opens the prompt for a case whose stored status is `newStatus`.
async function openPrompt(newStatus) {
  stubFetch({ [GETALL_URL]: jsonResponse([{ new_status: newStatus }]) });
  const answer = askStatusAfterSave(3111);
  await settle();
  return { answer, ...dialog() };
}

function pick(select, value) {
  select.value = value;
  select.dispatchEvent(new Event("change"));
}

beforeEach(() => {
  localStorage.setItem("loggedInUser", JSON.stringify({ uuid: UUID, username: "acting_user" }));
  // The unstubbed casehistory side-write 404s, and logs a warning saying so.
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  delete global.fetch;
  localStorage.clear();
  document.body.innerHTML = "";
  jest.restoreAllMocks();
});

describe("shouldAskStatusAfterSave", () => {
  test.each([null, "", "Draft", "2D design pending", "2D design drafted", "In Progress"])(
    "asks for %p",
    (status) => expect(shouldAskStatusAfterSave(status)).toBe(true)
  );

  // The case list stores its picks lower-cased.
  test.each(["2D design approved", "2d design approved", "3D design drafted", "Delivered", "Completed"])(
    "doesn't ask for %p",
    (status) => expect(shouldAskStatusAfterSave(status)).toBe(false)
  );
});

describe("askStatusAfterSave", () => {
  test("opens on the suggested status, notes the current one, and Update resolves to it", async () => {
    const { answer, select, current, update } = await openPrompt("2D design pending");

    expect(select.value).toBe("2d_design_approved");
    expect(current.textContent).toBe("Current status: 2D design pending");
    expect(update.disabled).toBe(false);
    expect(document.activeElement).toBe(select);

    update.click();
    await expect(answer).resolves.toBe("2d_design_approved");
  });

  test("Update resolves to a different status picked from the dropdown", async () => {
    const { answer, select, update } = await openPrompt("2D design pending");

    pick(select, "3d_design_pending");
    update.click();

    await expect(answer).resolves.toBe("3d_design_pending");
  });

  test("Not now resolves null", async () => {
    const { answer, notNow } = await openPrompt("2D design pending");

    notNow.click();

    await expect(answer).resolves.toBeNull();
  });

  test("Update waits for a status other than the current one", async () => {
    const { answer, select, update, notNow } = await openPrompt("2D design pending");

    pick(select, "2d_design_pending");
    expect(update.disabled).toBe(true);
    pick(select, "2d_design_drafted");
    expect(update.disabled).toBe(false);

    notNow.click();
    await expect(answer).resolves.toBeNull();
  });

  test.each(["2D design approved", "3D design drafted", "Completed"])(
    "a case at %p isn't asked: no pop-up, resolves null",
    async (status) => {
      const { answer } = await openPrompt(status);
      await expect(answer).resolves.toBeNull();
      expect(document.querySelector(".app-confirm-overlay")).toBeNull();
    }
  );
  test.each(["2D design approved", "3D design drafted", "Completed"])(
    "a case at %p isn't asked: no pop-up, resolves null",
    async (status) => {
      const { answer } = await openPrompt(status);
      await expect(answer).resolves.toBeNull();
      expect(document.querySelector(".app-confirm-overlay")).toBeNull();
    }
  );

  test.each([
    ["an error status", () => stubFetch({ [GETALL_URL]: jsonResponse({}, 500) })],
    ["no response", () => (global.fetch = jest.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))],
  ])("when the status read gets %s it still asks, and logs why", async (_, stub) => {
    stub();
    const answer = askStatusAfterSave(3111);
    await settle();
    const { select, current, update } = dialog();

    expect(current.textContent).toBe("Current status: couldn't be loaded");
    expect(select.value).toBe("2d_design_approved");
    expect(update.disabled).toBe(false);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("additionalcasedetails/getall"));

    update.click();
    await expect(answer).resolves.toBe("2d_design_approved");
  });
});

describe("applyStatusAfterSave", () => {
  const routes = () => ({
    [GETALL_URL]: jsonResponse([{ assigned_to: "alice", due_date: 555, comments: "rush" }]),
    [WRITE_URL]: jsonResponse({ ok: true }),
    [ROLE_URL]: jsonResponse([
      { role: "owner", username: "acting_user" }, // self, so never alerted
      { role: "coowner", username: "other_lab" },
    ]),
    [ALERTS_URL]: jsonResponse({ ok: true }),
  });

  test("stores the status's title and keeps the row's other fields", async () => {
    const calls = stubFetch(routes());

    await expect(applyStatusAfterSave(3111, "2d_design_drafted")).resolves.toBe(true);

    const write = calls.find((c) => c.url === WRITE_URL);
    expect(write.body[1]).toMatchObject({
      assigned_to: "alice",
      due_date: 555,
      comments: "rush",
      new_status: "2D design drafted",
    });
  });

  test("announces the new status to the case list tab", async () => {
    stubFetch(routes());

    await applyStatusAfterSave(3111, "2d_design_drafted");

    expect(JSON.parse(localStorage.getItem("caseStatus:3111")).status).toBe("2D design drafted");
  });

  test("alerts the case's other members, as a change on the case list does", async () => {
    const calls = stubFetch(routes());

    await applyStatusAfterSave(3111, "2d_design_drafted");

    const alerts = calls.filter((c) => c.url === ALERTS_URL);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].body[1]).toMatchObject({
      to_user: "other_lab",
      from_user: "acting_user",
      new_status: "2D design drafted",
    });
  });

  test("N/A clears the status, as on the case list", async () => {
    const calls = stubFetch(routes());

    await applyStatusAfterSave(3111, "na");

    expect(calls.find((c) => c.url === WRITE_URL).body[1].new_status).toBe("");
  });

  test("a failed write resolves false, and nobody is told", async () => {
    const calls = stubFetch({ ...routes(), [WRITE_URL]: jsonResponse({}, 500) });

    await expect(applyStatusAfterSave(3111, "2d_design_drafted")).resolves.toBe(false);

    expect(localStorage.getItem("caseStatus:3111")).toBeNull();
    expect(calls.some((c) => c.url === ALERTS_URL)).toBe(false);
  });

  test("a key that isn't a status is refused without a request", async () => {
    const calls = stubFetch(routes());

    await expect(applyStatusAfterSave(3111, "toString")).resolves.toBe(false);

    expect(calls).toHaveLength(0);
  });
});
