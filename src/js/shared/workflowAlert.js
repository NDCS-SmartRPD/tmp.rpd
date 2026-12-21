export function isWorkflowAlert(alert) {
  return typeof alert.alert_message === 'string' &&
    alert.alert_message.startsWith('SmartRPD: ') &&
    alert.alert_message.endsWith(`. Case ${alert.case_int_id}. Review in SmartRPD.`);
}
export function visibleAlert(alert, caseIds) {
  return !alert.case_int_id || caseIds.has(String(alert.case_int_id)) || isWorkflowAlert(alert);
}
export function escapeAlertText(text) {
  return String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
