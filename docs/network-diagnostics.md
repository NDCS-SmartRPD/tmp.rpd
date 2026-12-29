# Network and case diagnostics

Separate page: `src/pages/network_test.html`, available from the case-list profile menu and shared sidebar. Sign in with a registered account; anonymous shared links do not grant diagnostics access.

## Measurements and limits

Press Run to start three sequential API round trips, one 1 MiB binary download, and one 256 KiB synthetic upload. Upload bytes are discarded; upload throughput includes the full request/response round trip. These small application-path samples are not an internet speed certification. A single run is allowed per page; Stop, tab hiding, account changes and request deadlines cancel client work. Server requests already received may finish.

The optional case test checks normal case access and the metadata-only manifest, then opens the actual viewer in a visible same-origin preview. It requests Original Scan once initial viewer setup completes. It records startup, scan-button to first paint, viewer-open to first paint, mesh response headers/body plus JSON processing, mesh decode/parse/scene setup, analysis readiness, rendered vertices, main-thread long tasks and heap where supported. The original jaw byte estimate comes from the manifest and may differ from the parameterisation mesh actually rendered. Large cases can consume substantial bandwidth and memory. Keep the tab visible. The iframe is removed at completion or cancellation.

Server-Timing provides main DB pool wait/query and application spans for the sampled response, correlated by request ID. Spans are nested/overlapping and must not be summed. Unavailable metrics are null, never fabricated zeroes. Network-only runs do not measure case rendering. Native analysis failure marks a run partial; failures and cancelled runs are excluded from speed medians. Timing from the iframe is validated by origin, source window and per-run nonce.

## Central history and reports

The API authenticates every operation and derives admin permissions from the database. Users can read only their own reports; admins may request all users. Saving a case run rechecks membership and deletion. Local admin flags grant no server permission. The aggregate dashboard is a bounded comparison of the newest 200 runs from the last 30 days, not a complete census; truncation is displayed. Filters cover case, device class, manually selected connection, test and time window; comparison cohorts include case size and browser. Medians include completed samples only, with sample counts. Different case versions/workloads and cached versus uncached runs should be compared carefully.

Download an escaped standalone HTML report, open it for printing/PDF, export JSON, or export filtered dashboard CSV. CSV formula prefixes are neutralized. Offline saving retains the current report in memory for export/retry; closing the tab loses unsaved reports. Reports are client-reported observations, not verified service-level measurements.

Stored fields are allowlisted: timings, coarse browser family/major, OS/device class, viewport/capabilities, connection category, internal case reference, opaque revision vector and sizes. No patient names, filenames, mesh contents, raw user agent, IP address, credentials or raw request URLs are stored in the new reports table. Existing service request logging remains separate. Admin history includes the account username for attribution. Exported reports should be shared only with intended support recipients.

The additive InnoDB table `network_diagnostic_runs` has owner/time and global/time indexes. The API prunes up to 200 rows older than 90 days on successful saves; deletion is traffic-driven, so a scheduled purge is needed if a strict maximum retention guarantee is required. No clinical tables are migrated or backfilled. Rate limits: 30 probe/upload/save requests per user per minute, 4 active download responses per process, and 4 MiB maximum probe download. The diagnostics body parser caps requests at 384 KiB. Limits are process-local; deployment-wide enforcement should use a shared limiter if the API scales horizontally.

## Rollout and validation

Development and production rollout helpers explicitly prepare the additive table before restarting the new API. Deploy the API before publishing the web page. Roll back web/API code without dropping the diagnostics table. The production database is not modified by dev preparation.

Validation includes backend identity/scoping/payload/byte-cap tests, frontend unit tests for calculation/privacy/export safety, responsive browser tests for sign-in gating/server admin/central saves, a deterministic child-viewer bridge test, and existing case-access/share regressions. Dev smoke uses only temporary synthetic accounts/cases and removes their diagnostic rows during cleanup. These tests do not substitute for real mobile hardware/network field samples or Unity editor testing.

## Initial dev verification (29 December 2026)

The real dev API passed its deployment and synthetic smoke workflow, including central report saves, own-history isolation and cross-user rejection. The actual page was then tested in headless Chrome against the dev API with a synthetic tetrahedron case: all nine stages passed, the actual viewer completed in 1.61 seconds, the report saved centrally, and there were no browser page errors. This small synthetic test validates wiring, not large-case or mobile performance. Existing browser case-access/share scenarios passed (12 scenarios). The full web suite passed 1,183 tests; the API suite passed 131 tests. Windows junction checks required normal Windows permissions because the filesystem sandbox prevents junction creation.

Manual dev integration runner: set `DIAGNOSTIC_FIXTURE` to the private synthetic dev fixture file and run `node __tests__/network-diagnostics-dev.cjs`. It explicitly accepts only the dev origin and smoke-prefixed accounts, prints no credentials and serves the page on the API-approved localhost port 8089. Clean up the fixture using the API workflow afterward. The runner does not seed clinical data and is not part of unattended CI.
