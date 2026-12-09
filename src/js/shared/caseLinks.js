// Builds the 3D viewer URL for a case (ThreeDViewer.html reads ?id=<encryptedId>),
// shared by the case list's copy/QR actions and the 2D Case Note's emails.

import { lol } from "./crypt.js";
import { getAppBasePath } from "./pageContext.js";
import { apiPost, API_BASE, getLoggedInUser } from "./api.js";

const CREATED_LINKS_KEY = 'smartrpd:createdGuestLinks';
function createdLinkKey(caseId) {
  const uuid = getLoggedInUser()?.uuid;
  return uuid ? `${API_BASE}:${getAppBasePath()}:${uuid}:${Number(caseId)}` : null;
}
function savedLinks() {
  try { return JSON.parse(sessionStorage.getItem(CREATED_LINKS_KEY) || '{}') || {}; }
  catch { return {}; }
}
function saveLinks(links) {
  try { sessionStorage.setItem(CREATED_LINKS_KEY, JSON.stringify(links)); } catch { /* storage may be unavailable */ }
}
export function getCreatedShareLink(caseId) {
  const saved = savedLinks()[createdLinkKey(caseId)];
  if (!saved || typeof saved.token !== 'string' || !(Date.parse(saved.expiresAt) > Date.now())) return null;
  return { ...saved, url: `${buildThreeDViewerUrl(caseId, { forShare: true })}#share=${encodeURIComponent(saved.token)}` };
}
export function forgetCreatedShareLink(caseId) {
  const links = savedLinks();
  delete links[createdLinkKey(caseId)];
  saveLinks(links);
}
export function clearCreatedShareLinks() {
  try { sessionStorage.removeItem(CREATED_LINKS_KEY); } catch { /* storage may be unavailable */ }
}

// Substituted for localhost on shared links only: a phone scanning a QR code
// can't reach a dev machine's localhost.
const LIVE_VIEWER_BASE = "https://ndcs-smartrpd.github.io/tmp.rpd";

// Encrypts the id and respects the GitHub-Pages base path. `forShare` rewrites
// localhost to the live server; deployed builds always use their own origin.
export function buildThreeDViewerUrl(caseId, { forShare = false } = {}) {
  if (!caseId) return "";
  const encryptedId = lol(caseId);
  const host = window.location.hostname;
  const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "";
  if (forShare && isLocalhost) {
    return `${LIVE_VIEWER_BASE}/src/pages/ThreeDViewer.html?id=${encryptedId}`;
  }
  const basePath = getAppBasePath();
  return `${window.location.origin}${basePath}/src/pages/ThreeDViewer.html?id=${encryptedId}`;
}

export async function createSharedThreeDViewerUrl(caseId) {
  if (!caseId) return "";
  const key = createdLinkKey(caseId);
  const share = await apiPost("/case/share/replace", { caseIntID: Number(caseId) });
  if (key && key === createdLinkKey(caseId)) saveLinks({ ...savedLinks(), [key]: { token: share.token, expiresAt: share.expiresAt } });
  const base = buildThreeDViewerUrl(caseId, { forShare: true });
  return `${base}#share=${encodeURIComponent(share.token)}`;
}

// Always land on the MAIN case list. When this tab was opened from the case list,
// refocus that tab and close this one so editor/viewer tabs don't pile up.
export function returnToCaseList(caseListUrl) {
  try {
    if (
      window.opener &&
      !window.opener.closed &&
      window.opener.location?.pathname?.includes("case_list")
    ) {
      window.opener.focus();
      window.close();
      return;
    }
  } catch {
    // Cross-context opener.location access can throw; fall through to nav.
  }
  window.location.href = caseListUrl;
}
