# SmartRPD Meta App Review preparation

Prepared 21 December 2026. This is a review pack, not evidence of Meta approval.

## Verified state and pending gates

- Meta business portfolio 1424484386426042: NATIONAL DENTAL CENTRE OF SINGAPORE PTE. LTD., UEN 199505641M, business verification approved through registry matching and an ndcs.com.sg email code, without business-document uploads.
- App: SmartRPD Case Bot, 1185503463878329. Independent Tech Provider onboarding is started; App Review remains incomplete. A dashboard label saying "In review" on the generic checklist is not proof that a complete permission submission exists.
- Test sender: +1 555 635 1812, account 1749677986750341, phone-number ID 1536158952913889.
- Actual +65 8809 6916 must retain the Business phone app. Coexistence enrollment is not complete. Do not remove its current app account to force new-number registration.
- Never restore Nyunt's rejected membership on case 3723 for review. Use isolated synthetic cases and dedicated consenting demo accounts.

## Privacy pages

| Meta setting | Proposed URL after publishing | Source |
| --- | --- | --- |
| Privacy Policy URL | https://ndcs-smartrpd.github.io/tmp.rpd/privacy.html | privacy.html |
| User data deletion: instructions URL | https://ndcs-smartrpd.github.io/tmp.rpd/data-deletion.html | data-deletion.html |
| App website | https://ndcs-smartrpd.github.io/tmp.rpd/ | index.html |

Publication authorized by the user on 24 December 2026. Privacy and deletion pages are effective that date. The user-updated contact address (5 Second Hospital Avenue, Singapore 168938) is preserved; Meta business verification used the ACRA registered office separately. Verify public HTTP 200 access before entering the URLs in Meta. These static pages load local fonts/styles only and make no API calls.

The publication authorization covers the reviewed notice, including:

1. Naming National Dental Centre of Singapore Pte. Ltd. as responsible for this SmartRPD deployment.
2. Publishing shaikh.faid.omar@ndcs.com.sg as the monitored privacy/deletion contact (it was previously authorized only for Meta email verification).
3. The described manual deletion-request process, including who will act on requests. No automated deletion job or dedicated erasure endpoint exists.
4. The retention wording and actual institutional/project schedule. Token expiry does not erase database records; current WhatsApp records have no fixed automatic purge interval. Do not promise 30/90-day deletion without an implemented, approved process.
5. Hosting/provider and cross-border disclosures. Confirm actual storage/backup locations and approved arrangements with the deployment owner.
6. Scope: research pilot with synthetic or appropriately de-identified case material; staff identities and phone numbers remain personal information. Do not claim the complete app collects no PII.

After approval: replace the draft status and warning text with an agreed effective date; change "proposed" operator/contact wording to approved wording; resolve any retention changes; publish via the normal deploy branch. These changes should be reviewed before pushing because that branch automatically publishes GitHub Pages. No backend migration is needed for these pages.

## App icon and category

- Existing assets/profile.png is 128 x 128, below Meta's required 512–1024 square pixels.
- assets/meta/smartrpd-app-icon.png is an original 1024 x 1024 SmartRPD monogram proposal; editable SVG is alongside it. It does not reproduce the NDCS or Meta logo. Review it before uploading. Uploading Meta's icon form includes a rights certification; obtain action-time confirmation before accepting that certification.
- Suggested category: Business and Pages, if available, otherwise choose the closest collaboration/productivity category offered. Do not imply Meta certifies clinical safety.

## Permission explanations

Copy-ready drafts are in permission-explanations.md. Request only whatsapp_business_messaging and whatsapp_business_management for this implementation. Do not add broad business, ads, catalog, user-profile or other unrelated permissions to make a review pass.

Describe current and planned capabilities distinctly. The live app supports case collaboration and WhatsApp workflows. It does not currently offer an admin template-creation screen or a production Embedded Signup OAuth callback. Template administration is a controlled server-side API procedure. If Meta asks for these as part of the submission, implement/demonstrate the real procedure rather than claiming a nonexistent screen.

## Record two genuine demonstrations

Follow screencast-scripts.md. Videos are still to be recorded; no fabricated screenshots or recording evidence is supplied. Use test numbers and blank synthetic cases. Do not record production patient cases, contact lists, tokens, app secrets, passwords, PM2 environment dumps or unrelated chats.

prepare-template-demo.ps1 prepares a minimal template-creation request on the existing test account. By default it only shows a preview. Running with -Submit creates a new demo template using the live API process's existing token without printing that token. Run it on the API VM in PowerShell 7. It does not change the configured live notification template or send a message.

## Reviewer access

Prepare a dedicated least-privilege reviewer account with only synthetic case access. Do not give Meta existing admin credentials, faid123/bchow credentials, access tokens or patient data. Supply the account privately in Meta's review form, never in Git or these public Pages files. Ensure the reviewer can complete login (including any configured OTP) and provide reproducible steps. Current app authentication is SmartRPD login, not Facebook Login for end users.

Reviewer walkthrough:

1. Open the published app URL and sign in with the dedicated review account.
2. Open Profile and connect a consenting WhatsApp recipient; use the prefilled connection link and confirm the displayed identity in SmartRPD.
3. Open the assigned synthetic case. Queue an association notice or a handover.
4. Receive the approved test notification in WhatsApp. Once the button template is approved and configured, tap Open updates to open the relevant case menu.
5. Review a handover, select Accept/Decline and tap Confirm. Show the matching state in SmartRPD. Clinical approvals remain in the web app.
6. Show disconnect/STOP and the published privacy and deletion pages.

Before claiming button behavior in the submission, apply the JSON-column migration, activate the interactive feature and approve/configure the quick-reply template. See ../enable-whatsapp-buttons.ps1 and companion API docs/whatsapp-production.md. Deployment alone does not activate those settings.

## Hosted signup and production cutover

Meta's hosted-signup dialog requires a valid OAuth redirect URI. No callback exists in the current API. Do not use a generic profile page as a callback or expose an exchange code in frontend logs. A callback implementation must validate state, bind onboarding to an authorized administrator, exchange the code server-side, validate returned assets and avoid logging credentials. Meta review/eligibility may still block production Coexistence even after a callback exists.

Keep the existing test sender configured until actual account/phone IDs, token asset permissions, template, billing and Coexistence are confirmed. Do not copy the test BSUID-to-phone aliases by changing only their account IDs. Use the production worker installer pinned to the actual pair of IDs and reconnect pilot accounts without changing rejected case memberships.

## Submission readiness checklist

- [x] Business verification observed approved, without corporate document upload.
- [x] Privacy and deletion pages drafted, locally readable without login.
- [x] Permission descriptions and genuine-recording plans prepared.
- [x] Proposed 1024 px icon prepared.
- [x] User authorized publication of the reviewed operator/contact and data-handling notice on 24 December 2026.
- [ ] Published policy and deletion URLs verified publicly.
- [ ] Meta app settings completed with approved pages/icon/category.
- [ ] Interactive migration/flags and notification button template confirmed live.
- [ ] Two demonstration recordings completed with synthetic data.
- [ ] Dedicated reviewer account and privately supplied login instructions prepared.
- [ ] OAuth callback implemented and Coexistence onboarding completed.
- [ ] Permission submission reviewed and explicitly approved before submission.

## Official references

- https://developers.facebook.com/docs/whatsapp/solution-providers/app-review/sample-submission
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
- https://developers.facebook.com/documentation/development/terms-and-policies/privacy-policy
- https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback

Meta's live form currently asks for an icon between 512 x 512 and 1024 x 1024, a privacy-policy URL, an app category, a message-delivery screencast and a separate template-creation screencast. Requirements may vary with the requested permissions and account.
