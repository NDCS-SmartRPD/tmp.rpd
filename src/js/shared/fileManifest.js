import { API_BASE, callerIdentity, ApiError } from './api.js';
import { timedFetch, readTimedJson } from './performanceTiming.js';
import { readShareToken } from './shareSession.js';

// Always authorize/revalidate with the server. This module caches no permissions.
export async function readFileManifest(caseIntID) {
  const token = readShareToken();
  const response = await timedFetch(`${API_BASE}/files/manifest`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify([callerIdentity({ caseIntID })]),
  });
  let value = null;
  try { value = await readTimedJson(response); } catch { /* old APIs return an HTML route 404 */ }
  if ((response.status === 404 && !value?.error?.code) || response.status === 501) return null;
  if (!response.ok) throw new ApiError('Unable to read file manifest', response.status, value);
  if (value?.schemaVersion !== 1 || !Array.isArray(value.slots) || value.slots.length !== 4
    || new Set(value.slots.map(file => file.slotNumber)).size !== 4
    || value.slots.some(file => ![1, 2, 3, 4].includes(file.slotNumber)))
    throw new Error('Invalid file manifest');
  return value;
}
