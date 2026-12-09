// Case version history as both a modal widget and the standalone page, detected
// on DOMContentLoaded: #versionHistoryModal = widget, lone #versionList = page.

import { lol } from "../shared/crypt.js";
import { toast } from "../shared/toast.js";
import { logApi } from "../shared/apiLog.js";
import { API_BASE, MACHINE_ID, getLoggedInUser } from "../shared/api.js";


// ---------- Utils ----------
function getActiveCaseId() {
  // Case management: selected row or explicit window value
  if (window.selectedCaseId) return window.selectedCaseId;
  const tr = document.querySelector(".table-body-wrapper .case-table tbody tr.active");
  const id = tr?.dataset?.caseId;
  if (id) return Number(id);
  // Viewer pages: decrypt from URL ?id=
  const enc = new URLSearchParams(window.location.search).get("id");
  return enc ? lol(enc) : null;
}

function initialsFrom(name = "") {
  const p = name.trim().split(/\s+/);
  if (!p[0]) return "?";
  return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function actionToKey(s = "") {
  s = s.toLowerCase();
  if (s.includes("create"))  return "created";
  if (s.includes("edit"))    return "edited";
  if (s.includes("share"))   return "shared";
  if (s.includes("approve")) return "approved";
  if (s.includes("print"))   return "printing";
  return "other";
}

function formatMs(ms) {
  if (!ms) return "N/A";
  const t = ms.toString().length === 13 ? Number(ms) : Number(ms) * 1000;
  return new Date(t).toLocaleString();
}

const ICON_STYLE = 'width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

const TYPE_ICON = {
  created:  `<svg ${ICON_STYLE}><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  edited:   `<svg ${ICON_STYLE}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`,
  shared:   `<svg ${ICON_STYLE}><polyline points="16 6 20 10 16 14"/><path d="M4 12v-2a4 4 0 0 1 4-4h8"/><path d="M20 10v2a4 4 0 0 1-4 4H8"/></svg>`,
  approved: `<svg ${ICON_STYLE}><polyline points="20 6 9 17 4 12"/></svg>`,
  printing: `<svg ${ICON_STYLE}><polyline points="6 9 6 2 18 2 18 9"/><rect x="6" y="14" width="12" height="8"/><path d="M20 9h-16a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h2"/></svg>`,
  other:    `<svg ${ICON_STYLE}><circle cx="12" cy="12" r="3"/></svg>`
};

// ---------- Fetch helpers ----------
async function fetchUserIndexForCase(caseIntID, uuid) {
  try {
    const res = await fetch(`${API_BASE}/role/all/get`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        { machine_id: MACHINE_ID, uuid, caseIntID },
        { case_int_id: caseIntID }
      ])
    });
    logApi(res, "POST /role/all/get");
    if (!res.ok) return new Map();
    const arr = await res.json();

    const idx = new Map();
    arr.forEach(u => {
      const name = u.username || (u.email ? u.email.split("@")[0] : "") || "Unknown";
      const actor = { name, initials: initialsFrom(name) };
      const keys = [
        u.user_id, u.id, u.uuid,
        name ? name.toLowerCase() : null,
        u.email ? u.email.split("@")[0].toLowerCase() : null
      ].filter(k => k !== null && k !== undefined && k !== "");
      keys.forEach(k => idx.set(String(k).toLowerCase(), actor));
    });
    return idx;
  } catch {
    return new Map();
  }
}

export async function fetchCaseHistory(caseIntID, uuid) {
  const res = await fetch(`${API_BASE}/casehistory/getall`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Match Unity's JsonifyData(authData, CaseHistoryData) request shape. The
    // second object is required by some deployed API revisions, especially for
    // admin users selecting a case other than their current auth context.
    body: JSON.stringify([
      { machine_id: MACHINE_ID, uuid, caseIntID },
      { case_int_id: caseIntID },
    ])
  });
  logApi(res, "POST /casehistory/getall");
  let data = null;
  try {
    data = await res.json();
  } catch {
    // Preserve the HTTP status below when the API returns an empty/non-JSON body.
  }
  if (!res.ok) {
    const detail =
      data?.serverErrorMessage || data?.sqlMessage || data?.message || data?.code || "";
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  return Array.isArray(data) ? data : [];
}

// ---------- Render ----------
function resolveActor(userIndex, rawUserId) {
  if (rawUserId === null || rawUserId === undefined || rawUserId === "") {
    return { name: "Unknown", initials: "?" };
  }
  const key = String(rawUserId).toLowerCase();
  if (userIndex.has(key)) return userIndex.get(key);
  if (key.includes("@")) {
    const prefix = key.split("@")[0];
    if (userIndex.has(prefix)) return userIndex.get(prefix);
  }
  return { name: String(rawUserId), initials: initialsFrom(String(rawUserId)) };
}

// Render a single-line status row (loading / empty / error) into #versionList.
function renderHistoryMessage(label, sub = "—", glyph = "…") {
  const listEl = document.getElementById("versionList");
  if (!listEl) return;
  listEl.innerHTML = `<li class="vh-item">
    <div class="vh-row">
      <div class="vh-op">${glyph}</div>
      <div class="vh-col">
        <div class="vh-line1"><span class="vh-op-label">${label}</span></div>
        <div class="vh-line2">
          <span class="vh-user"><span class="vh-user-name">${sub}</span></span>
          <time class="vh-timestamp">—</time>
        </div>
      </div>
    </div>
  </li>`;
}

function renderVersionList(items, userIndex) {
  const listEl = document.getElementById("versionList");
  if (!listEl) return;

  items.sort((a, b) => (b.datetime || 0) - (a.datetime || 0));

  if (!items.length) {
    renderHistoryMessage("No history", "—", "•");
    return;
  }

  listEl.innerHTML = items.map(it => {
    const key    = actionToKey(it.action || "");
    const icon   = TYPE_ICON[key] || TYPE_ICON.other;
    const actorName = String(it.username || "").trim();
    const actor = actorName
      ? { name: actorName, initials: initialsFrom(actorName) }
      : resolveActor(userIndex, it.user_id);
    const timeTx = formatMs(it.datetime);

    return `
      <li class="vh-item" data-id="${it.id}" data-op="${key}"
          data-user-id="${it.user_id ?? ""}" data-ts="${it.datetime ?? ""}">
        <div class="vh-row">
          <div class="vh-op" aria-hidden="true">${icon}</div>
          <div class="vh-col">
            <div class="vh-line1">
              <span class="vh-op-label">${it.action || "—"}</span>
            </div>
            <div class="vh-line2">
              <span class="vh-user">
                <span class="vh-avatar" title="${actor.name}">${actor.initials}</span>
                <span class="vh-user-name">${actor.name}</span>
              </span>
              <time class="vh-timestamp" datetime="${it.datetime || ""}">${timeTx}</time>
            </div>
          </div>
        </div>
      </li>`;
  }).join("");
}

// Fetches history + the actor index, then renders (or an error) into #versionList.
// Callers set their own "Loading…" state first.
async function loadAndRenderHistory(caseId, uuid) {
  try {
    const [hist, userIndex] = await Promise.all([
      fetchCaseHistory(caseId, uuid),
      fetchUserIndexForCase(caseId, uuid)
    ]);
    renderVersionList(hist, userIndex);
  } catch (e) {
    console.error("Version history error:", e);
    renderHistoryMessage("Failed to load history", "Try again later", "!");
  }
}

// ---------- Modal widget ----------
function openModal() {
  const m = document.getElementById("versionHistoryModal");
  m?.classList.remove("hidden"); m?.classList.add("show");
}

function closeModal() {
  const m = document.getElementById("versionHistoryModal");
  m?.classList.remove("show"); m?.classList.add("hidden");
}

// Open the modal and load the active case's history. Exported for the viewer
// shells (viewerShell.js, 2DAnnotation.js) that trigger it programmatically.
export async function openVersionHistory() {
  const caseId = getActiveCaseId();
  const user   = getLoggedInUser();

  if (!caseId || !user?.uuid) {
    toast.warning("Please select a case first.");
    return;
  }

  renderHistoryMessage("Loading…", "Please wait");
  openModal();
  await loadAndRenderHistory(caseId, user.uuid);
}

function initWidget(modal) {
  const closeBtn = document.getElementById("closeVersionModal");
  closeBtn?.addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modal.classList.contains("show")) closeModal();
  });

  // Trigger button — case management only
  const btn = document.getElementById("viewVersionBtn");
  if (btn && document.getElementById("versionList")) {
    btn.addEventListener("click", async () => {
      document.getElementById("caseDropdown")?.classList.add("hidden");
      await openVersionHistory();
    });
  }
}

// ---------- Standalone page (VersionHistory.html) ----------
async function initStandalonePage() {
  const params = new URLSearchParams(window.location.search);
  const encryptedId = params.get("id");
  const caseId = encryptedId ? lol(encryptedId) : null;
  const user   = getLoggedInUser();

  document.getElementById("backBtn")?.addEventListener("click", () => history.back());

  if (!caseId || !user?.uuid) {
    toast.warning("No case selected. Please go back and select a case.");
    renderHistoryMessage("No case selected", "Return to case list and try again");
    return;
  }

  const caseLabel = document.getElementById("caseLabel");
  if (caseLabel) caseLabel.textContent = `Case #${caseId}`;

  renderHistoryMessage("Loading…", "Please wait");
  await loadAndRenderHistory(caseId, user.uuid);
}

// ---------- Bind (auto-detect mode) ----------
function initVersionHistory() {
  const modal = document.getElementById("versionHistoryModal");
  if (modal) {
    initWidget(modal); // widget pages carry the modal
    return;
  }
  // No modal but a list present → the standalone VersionHistory.html page.
  if (document.getElementById("versionList")) {
    initStandalonePage();
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initVersionHistory);
else initVersionHistory();
