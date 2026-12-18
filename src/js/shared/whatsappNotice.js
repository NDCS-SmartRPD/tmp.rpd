export function noticeDeliveryText(notice) {
  if (notice.state === 'rejected') return 'Rejected';
  if (notice.delivery !== 'failed') return notice.delivery || 'queued';
  if (String(notice.errorCode) === '190') return 'Failed: the WhatsApp access token needs updating.';
  if (String(notice.errorCode) === '131030') return 'Failed: verify the recipient in Meta’s test-recipient list.';
  return 'Failed: check the WhatsApp delivery configuration before retrying.';
}
