// Save & Return's follow-up question. Saving a 2D design never changes the case
// status, and the case list's Needs-action flag goes by the status alone, so once
// the design is on the server a case short of "2D design approved" is offered a
// status update, with "2D design approved" already picked.

import { confirmModal } from "../shared/toast.js";
import { STATUS_LABELS, normalizeStatus, statusLabel } from "../shared/apiLog.js";
import { STATUS_ORDER, pipelineRank } from "../shared/caseStats.js";
import {
  fetchAdditionalCaseDetails,
  sendCaseApprovalAlerts,
  updateCaseStatus,
} from "./caseNote.js";

const DESIGN_2D_APPROVED = "2d_design_approved";

// Whether Save & Return asks: only for a case short of "2D design approved" (N/A,
// Draft, 2D pending, 2D drafted or an unknown value). From approved on, it just returns.
export function shouldAskStatusAfterSave(apiStatus) {
  return pipelineRank(apiStatus) < STATUS_ORDER.indexOf(DESIGN_2D_APPROVED);
}

// "Status [dropdown]" with the current status noted under it (null: it couldn't be
// read). The options are the case list's status menu, in the same order.
function buildStatusPicker(current, suggested) {
  const content = document.createElement("div");
  content.className = "ann-status-prompt";

  const label = document.createElement("label");
  label.className = "ann-status-prompt-label";
  label.htmlFor = "annStatusPromptSelect";
  label.textContent = "Status";

  const select = document.createElement("select");
  select.id = "annStatusPromptSelect";
  select.className = "ann-status-prompt-select";
  for (const [value, text] of Object.entries(STATUS_LABELS)) {
    select.add(new Option(text, value));
  }
  select.value = suggested;

  const note = document.createElement("p");
  note.id = "annStatusPromptCurrent";
  note.className = "ann-status-prompt-current";
  note.textContent =
    current === null ? "Current status: couldn't be loaded" : `Current status: ${statusLabel(current)}`;
  select.setAttribute("aria-describedby", note.id);

  content.append(label, select, note);
  return { content, select };
}

// Asks whether to update the case status. Resolves to the chosen status key (e.g.
// "2d_design_approved"), or null when the case is at 2D design approved or beyond (no
// question), or the user says Not now or keeps the current status. A failed read still
// asks: the write reads again, and if that fails too the caller says so, where skipping
// the question would leave the status stale unnoticed.
export async function askStatusAfterSave(caseIntID) {
  const { ok, detail } = await fetchAdditionalCaseDetails(caseIntID);
  const current = ok ? normalizeStatus(detail?.new_status) : null;
  if (current !== null && !shouldAskStatusAfterSave(current)) return null;
  const { content, select } = buildStatusPicker(current, DESIGN_2D_APPROVED);

  const answer = confirmModal({
    title: "Update case status?",
    message: "Your 2D design is saved. Do you want to update the case status?",
    confirmText: "Update",
    cancelText: "Not now",
    content,
  });

  // confirmModal mounts `content` synchronously, so its Update button is reachable
  // here. Picking the current status again is no update, so Update waits for a change.
  const updateBtn = content.closest(".app-confirm-box")?.querySelector(".app-confirm-ok");
  const syncUpdateBtn = () => {
    if (updateBtn) updateBtn.disabled = select.value === current;
  };
  select.addEventListener("change", syncUpdateBtn);
  syncUpdateBtn();
  select.focus();

  return (await answer) && select.value !== current ? select.value : null;
}

// Writes the chosen status, which also tells the case list tab (see updateCaseStatus),
// and alerts the case's other members the way a change on the case list does. Resolves
// true once the status is stored. The alerts are awaited because the caller leaves the
// page next, and leaving would cancel requests still in flight.
export async function applyStatusAfterSave(caseIntID, key) {
  if (!Object.hasOwn(STATUS_LABELS, key)) return false;
  // The status's title, the form the Approve buttons store; N/A clears it, as on the
  // case list.
  const status = key === "na" ? "" : STATUS_LABELS[key];
  if (!(await updateCaseStatus(caseIntID, status))) return false;
  await sendCaseApprovalAlerts(caseIntID, { statusLabel: status }).catch(() => 0);
  return true;
}
