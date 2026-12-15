# WhatsApp pipeline — first implementation slice

**Superseded workflow behavior:** The [workflow update guide](whatsapp-workflows.md) describes immediate rejection/access revocation, automatic case notifications, handovers, status commands and the required second SQL migration. Follow that guide as well as the connection setup below. Its behavior supersedes the first-slice limitations below.

Implemented 15 December 2026. Sending is disabled by default. No database migrations or live messages were executed during implementation.

## What works in this slice

- Profile → WhatsApp notifications: consent, connect, refresh, confirm the sending WhatsApp account, disconnect, and association rejection.
- Case detail menu → WhatsApp association notice: an owner/co-owner selects an existing collaborator and records a notice. Repeated requests reuse the same notice/outbox entry for that case/user.
- Raw-body HMAC verification, account/phone-scoped webhook ingestion, duplicate inbound protection, CONNECT handling and STOP/UNSUBSCRIBE revocation.
- Separate transactional database pool and scheduled outbound worker. Delivery receipts are separate from the notice decision. Failed or ambiguous sends are not automatically retried.
- Administrator APIs for global channel revocation and rejected-association review.

This is a channel/notification foundation, not the complete agent. Automatic case-creation triggers, lab/clinic relationship authorization, responsibility handovers, status commands, clinical approval, natural-language AI, and Case Activity instrumentation are subsequent slices. Case roles remain the authority. Rejecting a notice blocks that notice and records an exception; it does not delete case membership. Admins must review access through existing case controls. The UI says this explicitly.

The existing backend has no lab/clinic organization and professional-role contract established for this integration. Do not infer clinician approval rights from owner/co-owner. Existing authentication uses UUID + recognized machine + live last_communications state; this integration follows that compatibility contract and rejects share/bearer credentials. It does not upgrade the application's authentication model.

## 1. Database

Apply [whatsapp-migration.sql](whatsapp-migration.sql) to a backed-up TEST database first, using a migration account. Target MySQL 8/InnoDB. Check existing users.uuid values fit VARCHAR(255), cases.id fits BIGINT UNSIGNED, and users.deleted exists (used by existing monitoring).

In MySQL Workbench open the SQL file, select the correct schema, and execute it. Or, in the MySQL client:

```sql
USE your_test_schema;
SOURCE C:/Users/Admin/Documents/GitHub/smartrpd-api/docs/whatsapp-migration.sql;
SHOW TABLES LIKE 'whatsapp_%';
```

The complete CREATE TABLE statements are in that file. No ALTER statements or new columns on existing tables are required.

| Table | Columns |
|---|---|
| whatsapp_accounts | user_uuid, recipient, pending_recipient, link_hash, link_expires, consent_at, consent_version, revoked_at |
| whatsapp_notices | id, case_int_id, actor_uuid, recipient_uuid, state, created_at, rejected_at |
| whatsapp_outbox | id, notice_id, recipient_uuid, state, delivery_state, provider_id, error_code, created_at, attempted_at |
| whatsapp_inbox | event_id, received_at |

Grant the runtime DB account SELECT, INSERT, UPDATE on these four tables, plus existing SELECT permissions on users, machines, last_communications, cases and case_members. Do not give the runtime account DDL. No foreign-key cascades are added. Latest consent state is stored, not an immutable consent history; establish retention and consent audit requirements before a broader rollout. Recipient identifiers are personal data: restrict DB access/backups and retention accordingly.

Repeated CREATE TABLE IF NOT EXISTS does not repair an incompatible pre-existing table: inspect definitions before reapplying. Rollback by disabling the integration and worker; retain tables for investigation rather than dropping records.

## 2. Meta services

1. Confirm with Meta/an approved provider that this dental workflow is eligible, including healthcare product restrictions and any information shared between clinical and lab users. The initial implementation only sends a generic operational notice.
2. Create/select your Meta business portfolio, developer app with WhatsApp, and WhatsApp Business/Messaging account. Use Meta's test number and test recipients first.
3. Decide whether the existing number must remain usable in the WhatsApp Business phone app. If yes, assess provider-assisted coexistence before migration. Do not delete its current account as an onboarding shortcut.
4. Record the business account ID, phone number ID, app secret, and system-user access token. Assign the app/account assets and required whatsapp_business_messaging and whatsapp_business_management permissions. Follow Meta's account-specific business verification, billing and publishing requirements.
5. Configure the webhook URL below and a random verify token of your choosing. Subscribe the app to the account and the messages field (inbound messages and outbound status receipts).
6. Create an approved utility template with **no variables, header, or dynamic URL buttons** for this first sender. Suggested body:

> A case association notice is available in SmartRPD. If the association is expected, no response is required. To review or reject it, open your SmartRPD profile: https://YOUR-WEB-HOST/PATH/src/pages/profile.html . Reply STOP to stop WhatsApp notifications.

Replace the URL with the actual deployed profile URL before submitting the template. No patient details, scans, or design screenshots belong in this template. Approval/category is determined by Meta. Configure the exact approved template name and language. The static link opens the profile and requires normal login; it is not an anonymous case-access token.

Official references checked during implementation:
- [Cloud API setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
- [Webhook setup and signature validation](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)
- [Messaging policy](https://business.whatsapp.com/policy)
- [Business App coexistence](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)

## 3. Runtime configuration

Set these environment variables in your API deployment's secret/configuration service AND worker environment. This server does not automatically load a .env file. Never put these in frontend config.js or Git.

```text
WHATSAPP_ENABLED=false
WHATSAPP_SEND_ENABLED=false
WHATSAPP_BUSINESS_NUMBER=65xxxxxxxx
WHATSAPP_ACCOUNT_ID=<account ID from Meta>
WHATSAPP_PHONE_NUMBER_ID=<phone number ID from Meta>
WHATSAPP_APP_SECRET=<secret>
WHATSAPP_VERIFY_TOKEN=<random secret you create>
WHATSAPP_ACCESS_TOKEN=<system-user access token>
WHATSAPP_GRAPH_VERSION=<supported version, e.g. v27.0>
WHATSAPP_TEMPLATE=<approved template name>
WHATSAPP_TEMPLATE_LANGUAGE=<approved language code, e.g. en>
```

Business number is digits only including country code. Pin the Graph API version supported by your Meta app. Database configuration continues to use the existing API config/db.config.js; no new database credentials are introduced.

Deploy the REST API changes and migration before the web changes. The registration in server.js must stay **before express.json** to preserve raw webhook bytes. Enable WHATSAPP_ENABLED=true after the migration. Keep WHATSAPP_SEND_ENABLED=false until your test identities/template are ready.

Webhook callback:

```text
https://YOUR-API-HOST/api/smartrpd/whatsapp/webhook
```

Use a public HTTPS host with a valid certificate and allow Meta inbound POST/GET access. Signature validation still applies; CORS does not authenticate webhooks.

Schedule this command from the API directory every minute, with the same secrets/config:

```text
node scripts/whatsapp-worker.js
```

Each invocation processes up to 50 jobs and exits. Node 18+ is needed for fetch and AbortSignal.timeout (Node 22 recommended). Set WHATSAPP_SEND_ENABLED=true only for the pilot. No automatic loop or scheduler is installed by these changes.

## 4. Pilot procedure

1. Sign into SmartRPD → View Profile → agree to notifications → Connect WhatsApp.
2. Send the prefilled CONNECT message to the business number. Return to profile, refresh, inspect the displayed sender identifier and explicitly confirm it. No typed OTP is needed. The connection reference expires after ten minutes.
3. Repeat for the receiving clinician using their own account/WhatsApp.
4. As a case owner/co-owner, open a case's menu → WhatsApp association notice → select the collaborator → Queue notice. The recipient must already be an eligible member; the bot grants no access.
5. Run the worker. Verify queued → sent and inspect delivery_state separately. Silence leaves the notice unopposed; it never produces an approval.
6. Recipient opens the template's profile link, signs in if necessary, and rejects an incorrect association. Check the administrator exception API. Handle case membership separately in existing case controls.
7. Send STOP. Verify new queued messages stop. Also test profile disconnect and administrator revocation.

## API contract

All authenticated operations are POST with the existing envelope:

```json
[{"uuid":"SIGNED_IN_USER_UUID","machine_id":"RECOGNIZED_MACHINE"},{"caseIntID":123,"recipientUuid":"EXISTING_MEMBER_UUID"}]
```

Paths below are relative to /api/smartrpd/whatsapp:

| Path | Payload / result |
|---|---|
| account | empty → own connection state |
| connect | consent:true → wa.me URL |
| confirm | recipient, consent:true → activate own pending account |
| revoke | empty → revoke own channel |
| notices | empty → latest 100 own notices |
| notices/create | caseIntID, recipientUuid → owner/co-owner queues notice |
| notices/reject | id → recipient rejects notice |
| admin/revoke | userUuid → administrator revokes user channel |
| admin/rejections | empty → latest 100 objections for administrator review |

Share credentials are rejected. Administrators do not bypass the owner/co-owner check to send notices. These administrator controls follow the current global is_admin role; organization-scoped administration is not implemented.

## Operations and limitations

- Outbox notice state and delivery receipt state are different. A read receipt is not acceptance.
- Unknown sends are intentionally not retried. A network timeout or crash may occur after Meta accepts a message. Investigate before any manual retry.
- A worker crash can leave a job in sending. Flag stale sending jobs operationally; do not blindly reset them to queued.
- Delivery receipts arriving before provider_id is persisted may be missed. This slice stores inbound deduplication IDs, not full webhook payloads or a status inbox. Durable receipt reconciliation is a later enhancement; do not use delivery receipts as a clinical assurance.
- Revocation is checked before dispatch; a message already in flight may still arrive. Previously delivered messages cannot be recalled by this integration.
- Queue selection skips revoked/deleted/inaccessible recipients. Review queued jobs for removed memberships or deleted cases; they will not be dispatched while access is absent.
- No raw message bodies, connection tokens, or credentials are logged/stored in the inbound table. CONNECT references are stored only as hashes.
- Restrict rollout to named pilot users. The existing application authentication contract needs a separate security review before expanding automated account actions.
- Live MySQL migration, Meta template approval, webhook/network delivery, and live identity binding require your test deployment; mocked tests cannot establish those properties.

To inspect operations:

```sql
SELECT state, COUNT(*) FROM whatsapp_outbox GROUP BY state;
SELECT id, notice_id, state, delivery_state, error_code, attempted_at
FROM whatsapp_outbox ORDER BY id DESC LIMIT 100;
SELECT id, case_int_id, actor_uuid, recipient_uuid, rejected_at
FROM whatsapp_notices WHERE state='rejected' ORDER BY rejected_at DESC LIMIT 100;
```

Keep inbox deduplication IDs at least as long as Meta retries plus your recovery window (use 30 days for the pilot). Set consent/audit retention with your data owner; do not delete case objections automatically.
