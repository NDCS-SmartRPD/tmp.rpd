# Genuine Meta App Review screencast scripts

Record two short, legible clips. Narration or captions should identify the app, permission and action. Do not edit footage to imply an action succeeded when it did not. Capture real results; Meta controls template approval and delivery.

## Before recording

Use blank synthetic case 3816 only if its collaborators consent, otherwise create a separate synthetic case and dedicated accounts. Never re-add Nyunt to case 3723. Hide unrelated case lists/chats and notification previews. Close token/app-secret pages and disable shell command echo/transcription if it could expose credentials. Do not record `pm2 jlist` or environment dumps.

The UI currently requires no Facebook login from SmartRPD end users. Do not stage a Facebook end-user sign-in flow that does not exist.

## Clip 1: whatsapp_business_messaging

Suggested opening caption: "SmartRPD Case Bot — operational research case communications; synthetic demonstration."

1. Show the app name and dedicated review/demo account. Open the public privacy/deletion links, then Profile.
2. Show the WhatsApp notification consent, prefilled Connect link, recipient sending it, and the account identity being confirmed in SmartRPD. Do not expose a reusable connection token in the final video; crop or mask it while retaining the real linking sequence.
3. Open the synthetic case and create one association notice or handover from the sender account. Show the saved requested state.
4. Switch to the consenting recipient's WhatsApp and show the same notification arriving. Do not use an unrelated order-confirmation message as evidence of SmartRPD delivery.
5. With the button template and interactive feature enabled, tap Open updates, Review handovers, Accept, then Confirm. Show the saved reply and the accepted state in SmartRPD. If the feature is not active, do not claim buttons work in that clip; activate and record later.
6. Demonstrate optional operational status advancement, with review/confirmation. Explain that clinical approvals require SmartRPD.
7. Send STOP or use Disconnect. Refresh the profile and show the inactive connection. Explain that historic records are subject to the deletion-request process.

Expected evidence: SmartRPD initiated the actual operational notification; WhatsApp received it; a real inbound action changed authorized case state only after confirmation; opting out is visible.

## Clip 2: whatsapp_business_management

Suggested opening caption: "SmartRPD — controlled server-side creation of a utility message template on Meta's test account."

1. Show the demo script filename and a non-secret explanation of the test account. Do not reveal the stored system-user token or application secret.
2. Run prepare-template-demo.ps1 without -Submit to show the proposed synthetic template content and name.
3. Run the same script with -Submit. This makes the real template-creation API request; show the returned template ID, name, status and category.
4. The script retrieves that template from the same account. Show the retrieved record, or open the matching record in WhatsApp Manager. Do not imply PENDING means APPROVED.
5. State that this is an administrator operation; SmartRPD does not expose credentials or template administration to ordinary case users.

If Meta requires creation from a dedicated product screen rather than the demonstrated server procedure, implement that screen before submitting. Do not invent an existing template-management interface in the written permission explanation.

## Final review before upload

Check that the published privacy URL works without login, app name matches, reviewers have working synthetic account access, and neither clip contains patient data, real unrelated conversations, login credentials, API tokens or secrets. Supply recordings only in Meta's private review form. Obtain approval before accepting any new certifications/terms in the submission.
