# WhatsApp case workflows

This update extends the initial connection pipeline. It has not been deployed and no live database migration or WhatsApp send has been performed.

## Deployment and SQL

1. Back up the TEST schema. Confirm `cases`, `case_members`, `user_case_status`, `case_share_links`, `alerts`, `additional_case_details` and all WhatsApp tables use InnoDB. Confirm the existing share-link migration has been applied. Stop case writers while applying the migration to avoid a gap between snapshot seeding and trigger creation.
2. Apply [whatsapp-migration.sql](whatsapp-migration.sql) if the initial four tables are not installed.
3. Apply [whatsapp-workflow-migration.sql](whatsapp-workflow-migration.sql) **once**, in order, in the same schema. It alters two WhatsApp tables, creates six supporting tables and installs six triggers. It does not add columns to existing case/user tables.
4. Deploy the REST API and web changes together. Restart the scheduled worker with the new code. Keep `WHATSAPP_SEND_ENABLED=false` until the migration and pilot checks pass.
5. Disable legacy anonymous viewer mode: `LEGACY_SHARED_VIEWER_UNTIL` must be unset or expired. The API refuses to enable this integration while legacy anonymous viewing remains active.
6. Use the initial [service setup guide](whatsapp-setup.md) for Meta account IDs, credentials, webhook configuration, template approval and environment variables. Replace the old association-only template with an approved general operational template, for example: “An update is available in SmartRPD. Open your profile to review case notices and handovers: YOUR_PROFILE_URL. Reply STOP to stop WhatsApp notifications.” The configured template remains static with no variables.

The migration creates `whatsapp_events`, `whatsapp_handovers`, `whatsapp_operations`, `whatsapp_changes`, `whatsapp_status_snapshot`, and `whatsapp_commands`. It extends `whatsapp_outbox` with an event reference and `whatsapp_inbox` with an actor, normalized command text and processing time. See the SQL file for every column and statement.

Give the migration account TRIGGER and DDL privileges. Runtime API/worker accounts need SELECT/INSERT/UPDATE on the new tables; DELETE on case_members and user_case_status; UPDATE on case_share_links and additional_case_details; INSERT on alerts and additional_case_details; plus existing permissions. Triggers execute with their definer's rights: use a durable restricted definer with only the required table permissions, not an ephemeral personal migration account. Confirm your managed MySQL trigger/binlog restrictions with the database operator.

```sql
SOURCE C:/Users/Admin/Documents/GitHub/smartrpd-api/docs/whatsapp-workflow-migration.sql;
SHOW TRIGGERS;
SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
('cases','case_members','user_case_status','case_share_links','alerts','additional_case_details');
```

Database trigger creation is not transactionally rolled back by MySQL DDL. Inspect the resulting tables/triggers if a migration stops midway; do not blindly rerun the entire script. Test in a schema clone first. Live MySQL execution is still required to validate the migration against your actual schema.

## Immediate rejection

Rejection locks the case and notice, removes every role held by the rejecting user in that case, clears their user_case_status entries, cancels pending handovers involving them and queued case messages, records the rejection and persists notifications in the same transaction. Failure to persist notifications rolls back the entire operation. Repeating a successful rejection is a no-op.

All current case share links are revoked. Bearer links do not identify the recipient, so revoking only the clinician's own links would leave lab-issued links usable. Other collaborators keep their authenticated access and can create new links. Previously downloaded files and information already visible on a device cannot be recalled. Global administrators retain administrative authority; clinical accounts should not have global admin privileges.

Recipients are the original notice sender, remaining case owners/co-owners, and all active administrators. These are the available lab contacts in the current schema; a formal lab organization model is not yet present. They receive an in-app alert immediately after commit, and a queued generic WhatsApp notification if they have opted in and connected an account. WhatsApp outages do not prevent access revocation. Neither unconnected users nor opted-out users are messaged over WhatsApp.

Insertion/update guards prevent older clients from silently re-adding a rejected membership. There is deliberately no automatic reset of a rejection. A future reauthorization workflow needs explicit recipient participation; do not delete the rejection record to bypass it.

Automatic association notices target added co-owners/users, not owners. Manual sending also excludes owners. If you previously sent an owner a notice in the initial pilot, review that exceptional record before rollout: rejecting all owner roles can leave a case needing administrator ownership recovery.

## Automatic notifications

The database captures new case collaborators and eligibility-changing role updates. This covers web, desktop and other API clients, including the collaboration assignments made during case creation. A case created with only its owner has no recipient to notify until a collaborator is assigned.

Case status INSERT/UPDATE writes also append change signals. The worker consumes committed signals and creates durable notifications. Its status snapshot suppresses unchanged statuses, including legacy full-record REPLACE saves. The notification pipeline does not alter those legacy status writes.

The triggers persist signals even when sending is disabled. Keep the worker running with the integration enabled to process them; actual sends remain separately gated. The worker drains up to 100 changes, 50 inbound commands and 50 messages per invocation. Schedule every minute; increase scheduling capacity if the backlog exceeds those limits. Old cases are not bulk-notified by the migration.

## Handovers

Open a case menu → **Handovers and status**, choose an existing collaborator and a task: design, fabrication, review or delivery. The sender remains responsible for that task until the recipient selects accept. Decline and sender cancellation are explicit terminal decisions. Case ownership is unchanged. There can only be one pending request for the same case/task; case-row locking serializes competing requests.

Recipients can act from their profile's pending-handover list, the case menu, or WhatsApp. Sender and recipient must both still have case access when a decision is committed. Rejection cancels pending requests. Handovers are operational task records, not clinical approvals or revision-specific design sign-off.

## Status updates

The new controls allow only the next stage in SmartRPD's existing sequence. Each request supplies the status seen by the user; a concurrent update causes a conflict rather than an overwrite. Only new_status is updated, so instructions, due date and shade are preserved.

Design approval stages use the existing SmartRPD design-review workflow. They cannot be approved through these operational endpoints or WhatsApp commands. Existing authorized web/desktop status writes remain compatible and generate automatic notifications.

## WhatsApp commands

```text
STATUS 123
HANDOVER 123 lab_username fabrication
ACCEPT 11111111-1111-1111-1111-111111111111
DECLINE 11111111-1111-1111-1111-111111111111
CANCEL 11111111-1111-1111-1111-111111111111
SET STATUS 123 out_for_delivery
CONFIRM <reference returned by the bot>
STOP
```

Use a single-word existing case username for HANDOVER. Use the web selector for usernames containing spaces. Status keys use underscores. The bot previews mutations and returns a five-minute CONFIRM reference tied to the connected account. STATUS is read-only. Confirmation rechecks access and state. Operation IDs make repeated confirmations safe against double execution and reject attempts to reuse an ID for a different action.

Only accounts connected through the signed-in web confirmation can issue commands. Requests from unknown/revoked accounts have no effect. Inbound deduplication and processing are durable. The assistant is deterministic; free-form AI interpretation is not enabled.

Replies use service messages only within a conservative 23-hour limit measured from the original inbound message timestamp. Old commands/replies are not sent outside that window. Proactive notices continue to use the approved utility template. A generic notification links users to their profile; it contains no patient details or clinical files.

## New authenticated API operations

All use the existing `[identity,payload]` POST envelope under `/api/smartrpd/whatsapp`:

| Path | Payload |
|---|---|
| workflow/get | caseIntID |
| workflow/pending | empty; own pending handovers |
| workflow/command | operation (stable UUID per intent), command |

Command shapes:

```json
{"action":"handover","caseIntID":123,"recipientUuid":"existing-user-uuid","task":"fabrication"}
{"action":"accept","id":"handover-uuid"}
{"action":"decline","id":"handover-uuid"}
{"action":"cancel","id":"handover-uuid"}
{"action":"status","caseIntID":123,"status":"out_for_delivery","expectedStatus":"in_production"}
```

These operations use current case membership, not caller-supplied professional titles. A formal organization/professional-role policy, revision-bound approval and AI interpretation remain outside this update.

## Pilot acceptance

- Create a test case and add a connected clinician. Run the worker and verify one association notice. Repeat an unchanged status save; verify no extra status event.
- Reject the notice. Verify the clinician has no case_members rows, pending requests are cancelled, old share URLs fail, lab/admin alerts exist and re-invitation fails.
- Request/accept/decline/cancel handovers using two real test accounts. Try another participant, duplicate requests, expired confirmations, and a recipient removed between preview and confirmation.
- Advance an operational status, then try a stale status, a skipped stage, and a clinical approval over WhatsApp. Confirm instructions, shade and due date remain unchanged.
- Send STOP; verify queued sends/commands cannot continue. Test sending disabled, delivery failures and worker restarts.
- Run `npm test` in the API repo; web `npm test`, `npm run lint`, `npm run build`; browser fixture `node docs/whatsapp-smoke.cjs` (mock backend).

Before production, test the SQL triggers and transactional rollback with your actual MySQL schema, validate Meta templates/eligibility and the configured test number, and confirm operational monitoring for unknown/stale sends. No live service or database claim is established by the mocked tests alone.
# Resending failed association notices

Case owners/co-owners can select a recipient in the WhatsApp association notice dialog and click **Resend WhatsApp notice**. Recipients can also retry their own failed notice from Profile → WhatsApp notifications. Fix the displayed cause first (for example, an expired token or an unverified Meta test recipient).

The API checks current case membership, recipient consent/connection and notice state in a transaction. Only explicitly recognized Meta rejection errors with no provider message ID or delivery receipt can be requeued. Rejected associations, queued/sending/sent messages, delivery failures after acceptance and ambiguous outcomes cannot be resent through this action. Repeated clicks do not create additional outbox rows. No database migration is required.

Endpoints: authenticated POST `whatsapp/notices/case` with `{caseIntID}` lists owner/co-owner delivery states; POST `whatsapp/notices/resend` with `{id}` requeues an eligible notice. Profile `whatsapp/notices` includes `errorCode` and `canResend`.
