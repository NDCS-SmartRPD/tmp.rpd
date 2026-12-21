# Permission explanation drafts

These describe the intended research case-management use. Edit them to match the actual deployment and footage before submitting. Do not claim production Coexistence or button activation is complete until verified.

## whatsapp_business_messaging

SmartRPD Case Bot supports consent-based operational communications between authorized SmartRPD research users, clinicians and dental laboratory collaborators. Users link their own WhatsApp account from an authenticated SmartRPD profile and explicitly agree to notifications. The app sends approved utility-template notifications about case associations, handovers and status updates, and processes users' inbound commands or interactive button/list selections.

Within an active service window, users can review a case's operational status, request a handover to an existing case collaborator, accept/decline/cancel a handover, or advance an allowed operational stage. Changes require a short-lived confirmation bound to the connected user. The server checks current case membership and rejected-association records, and deduplicates confirmed operations. Clinical design approval remains in SmartRPD; the bot does not make treatment decisions. A rejected association removes case access and alerts the responsible users. Reconnection does not restore rejected membership.

WhatsApp identifiers, recognized commands/selections, case IDs, operational replies and delivery metadata are used to route and audit these communications. The integration does not automatically send patient files or clinical scans. Research demonstrations use synthetic cases. Users can send STOP/UNSUBSCRIBE or disconnect in their profile. Privacy and deletion instructions explain retained records and the manual request process.

Screencast: show actual SmartRPD consent/connection, a synthetic-case notification received in WhatsApp, an inbound reply/button action, its confirmation and the resulting state in SmartRPD. Show only features enabled in the recorded build.

## whatsapp_business_management

SmartRPD needs this permission for controlled administration of the WhatsApp Business/Messaging account used by its case-management service, including managing the utility-message templates needed for operational notifications and configuring the integration's authorized account assets/subscriptions. Meta credentials remain on the server and are not exposed in the browser or shared with SmartRPD end users.

The current implementation administers templates through a controlled server-side Meta API procedure. It does not yet provide an end-user template-management screen. The management demonstration will show a real API request that creates a synthetic utility template on the test account, followed by retrieval of that same template from Meta, without exposing the access token. The prepared script does not send messages or change the live notification template.

Independent Tech Provider onboarding and Coexistence for the existing Business app number are planned. The production OAuth callback and onboarding are not yet complete; do not describe other organizations as already onboarded or claim an existing Embedded Signup customer workflow.

If Meta determines only a narrower permission set is necessary for the final deployment, revise the request accordingly. Do not claim the messaging bot itself needs broad access to all Meta business assets.
