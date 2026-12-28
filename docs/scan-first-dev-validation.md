# Scan-first and file manifest: dev validation, 28 December 2026

The API is deployed on **dev only**, revision `ac4927ddb377543a99f45c8cb38efa0bd883405d`. The frontend candidate is on `codex/scan-first-dev`, with a local dev preview. Nothing in this change has been promoted to live. The DLL repository was not modified, committed or pushed.

## Measured result

| Synthetic STL size per jaw | Baseline first scan | Candidate first scan | Improvement |
|---|---:|---:|---:|
| 5 MiB target, desktop viewport | 9.22 s | 6.26 s | 32.1% |
| 20 MiB target, desktop viewport | 37.90 s | 27.76 s | 26.8% |
| 5 MiB target, mobile viewport | 9.28 s | 6.38 s | 31.3% |

Desktop rows are means of **two** measurements per frontend/size, alternating order: baseline/candidate, then candidate/baseline. Ranges: 5 MiB baseline 9.19–9.26 s, candidate 6.261–6.262 s; 20 MiB baseline 37.79–38.02 s, candidate 27.17–28.35 s. Mobile is one sample per frontend on a 390×844 touch viewport, on the same desktop CPU, without CPU/network throttling. It is not a physical phone result or a p95.

Both frontends used the same dev API, database and private marked synthetic case. Baseline was the published frontend at live web revision `27e17c3`, redirected to dev before modules loaded; candidate was served locally. Every production API request was blocked; there were **zero attempts**. Timings start at the explicit Original 3D Scan action, after initial design loading, so different frontend hosting does not drive the measured scan result. Each browser context was fresh. Chrome 159.0.8154.59 with SwiftShader software WebGL was used; GPU frame rate is not representative. The 5 MiB target generated 5,198,484 bytes / 103,968 triangles per jaw; 20 MiB generated 20,884,984 bytes / 417,698 triangles per jaw.

The candidate's all-enrichment-ready means were 6.28 s and 27.78 s. On these samples native computation completed before mesh transfer, so much of the gain comes from overlapping work. A separate real-dev test held the occlusion response until after the scan was visible, proving that native completion no longer gates first render. The final build repeated this on 20 MiB/jaw: first frame 25.12 s, enrichment 38.82 s after the intentionally held response was released. That controlled-delay run is excluded from the A/B means.

## What changed

- Original scan transfer and parsing run alongside native heatmaps. The plain scan can render first. Late heatmaps update colour variants without reparsing the mesh, moving it, changing vertex order or resetting visibility. Analysis buttons wait with a busy state. Access loss/page exit invalidates pending application.
- `POST /files/manifest` returns occupied slots, filenames, decoded byte sizes, encoded sizes and opaque per-file/aggregate versions. It returns no mesh data. Every request runs the existing login/case/shared-permission checks; shared guests receive no raw-file metadata.
- MySQL sidecar metadata and 18 transactional triggers cover existing jaw, raw and four-slot INSERT/UPDATE/DELETE writers, including Unity and direct legacy SQL. Each write advances a revision; deletion retains a tombstone, so recreate cannot reuse an old revision. Revision changes roll back with the file transaction. Versions are revision tokens, not content hashes or permission caches.
- First authorized access lazily initializes metadata for that one case. This one-time path reads existing sources inside MySQL to derive sizes; it does not send payloads to Node or scan every case. Warm requests query only the sidecar tables. Large legacy cases may still have a slower first manifest, which was not measured here.
- Upload controls revalidate metadata on opening; they make one manifest call and no STL availability probes. The viewer skips empty slots and downloads only occupied meshes it renders. A changed slot revision causes reload on switching back to design view. This is revalidation on interaction, not continuous cross-client live updates.
- Unknown/pending/failed metadata cannot advertise empty upload targets. A closed/reopened panel retries. Unsupported old API routes retain a compatibility fallback; 401/403/500, semantic case 404 and malformed manifests do not permit that fallback.

Warm manifests were **1,633 bytes** at 5 MiB/jaw and **1,639 bytes** at 20 MiB/jaw. Three reads per size: 5 MiB end-to-end 27.16/28.84/55.09 ms; 20 MiB 27.04/29.52/68.67 ms. Server app time was about 10–11 ms, DB query total 7–8 ms, pool wait 0.24–0.37 ms. Response size stayed essentially constant as meshes grew. These are sequential warm measurements, not a concurrency capacity test.

## Validation

- API: 120 automated tests; dev migration/deploy succeeded; **67 real dev API checks** passed. Includes owner/coowner/user/guest, outsider denial, shared scope, cross-case denial, rotation/revocation, delete/recreate revisions, direct SQL writers and transaction rollback.
- Frontend: **1,179 tests in 60 suites**, production build, lint with zero errors (one existing `viewerShell` unused-function warning; existing webpack size warnings).
- **12 isolated access browser scenarios**; **12 real-dev browser journeys** across baseline/candidate; **8 additional final-build checks** for pending heatmap controls, external slot save/version reload, disabled upload targets while metadata is pending/failed, and retry. No page errors or heatmap vertex mismatch warnings in the final large-mesh checks.
- Actual Unity 2021.3.26f1 editor: **32 checks**, zero captured runtime errors. Real login handler, visible case list, four access roles, outsider denial, original/raw/slot retrieval through project processors and parser, save/readback, manifest revision after Unity save, share scope/write/cross-case denial, rotation/revocation, installed managed/native DLL call, logout/session denial. Temporary harness removed, original configuration restored byte-for-byte, synthetic local cache removed. Pre-existing Unity edits preserved.
- Synthetic dev fixtures were removed through the successful guarded cleanup workflow. Retired owner and share credentials both returned 401 afterward; dev and live health endpoints returned 200. The private fixture artifact/local credential file were deleted. No patient cases were changed. See linked cleanup evidence below.

[Dev deploy](https://github.com/NDCS-SmartRPD/smartrpd-api/actions/runs/52254580085) · [67-check fixture run](https://github.com/NDCS-SmartRPD/smartrpd-api/actions/runs/52255217041) · [Synthetic cleanup](https://github.com/NDCS-SmartRPD/smartrpd-api/actions/runs/52258100512)

[Raw A/B measurements](benchmarks/scan-first-benchmark-results.json) · [Real browser journeys](benchmarks/scan-first-browser-results.json) · [Version/deferred-analysis checks](benchmarks/scan-first-versions-results.json) · [Unity results](benchmarks/scan-first-unity-results.json)

## What is still slow / next work

For 20 MiB/jaw, `/stl/get` still delivers roughly 55.7 MB of base64 JSON for roughly 41.8 MB of binary. Candidate body transfer plus JSON consumption took 24.73–25.80 s, versus 22.81–22.88 s baseline; this release does **not** make transport faster. Parallel native work can compete for bandwidth, but removing the sequential gate still improved time to scan. STL server app time was 0.77–0.90 s, DB query time 0.32–0.38 s and pool wait below 1 ms in these sequential samples. Increasing the pool or adding Redis would not remove this measured transfer cost.

1. Move STL bytes to private GCS and issue short-lived binary URLs only after existing case/share authorization. Keep revisions/metadata in MySQL, add resumable uploads, then compare transfer bytes, memory and TTFB. Do not expose objects publicly or cache authorization/signed URLs as reusable case metadata.
2. Move parse/weld work into a worker. The candidate still had main-thread tasks about 1.2–1.4 s on larger scans, and vertex welding took roughly 0.3–0.4 s per jaw. Scan-first improves wait time; it does not eliminate browser stalls or memory pressure.
3. Isolate/cap native compute concurrency and cache results by case/file revision plus analysis parameters/tool version. A cache must invalidate on every relevant save and remain behind current permission checks. Redis may help job coordination or shared result metadata later; it is not a place to put large base64 meshes. No Redis service was installed in this change.
4. Keep direct STL download separate from complete ZIP/report generation; move large ZIP creation to bounded background jobs and reuse versioned results. That flow is unchanged and not re-benchmarked in this change.
5. Before instance/pool/DB tuning, run a bounded concurrent dev test and inspect GCP CPU, memory, egress, native worker pressure, DB queue/query time and slow query plans together. Current pool waits do not justify a larger pool. Confirm API/database/storage region and network path from GCP inventory; this change does not claim those deployment details were verified.

## Reproduce / preview

`npm ci`, `npm run build`, then `node scripts/scan-first-dev-preview.cjs` starts a local-only preview at `http://127.0.0.1:8090`. It injects the fixed dev API before modules and uses a `connect-src` policy to block live API calls. It does not publish a site or change the live frontend.

The opt-in `scripts/scan-first-dev-smoke.cjs`, `scan-first-dev-benchmark.cjs` and `scan-first-dev-versions.cjs` require `SMART_RPD_SMOKE_FIXTURE` pointing to a freshly retained private **dev** fixture and `SMART_RPD_WEB_ROOT` pointing to this checkout. Benchmark/version checks also require `SMART_RPD_BENCHMARK_REPORT` as an output path outside the checkout. These scripts mutate only that marked synthetic dev case; run sequentially and clean it through the dev cleanup workflow. Never commit fixture files. The benchmark is deliberately bounded to 5/20 MiB per jaw.

## Live gate / rollback

Live API runtime remains `c0dcd99` (main contains later documentation-only commits); live web remains `27e17c3`. The frontend feature branch is not a live release. Before live promotion, prepare/verify the metadata tables and 18 triggers on the **live** database through an explicitly guarded live migration, then deploy the additive API and run live access/sharing/Unity smoke checks before frontend publication. The dev preparation script intentionally refuses live targets; merging code alone is insufficient to migrate live.

The schema is additive. Do not bulk backfill the large live mesh tables during a deployment. Monitor one-case cold initialization and write overhead from deriving byte size in triggers; bound/retry initialization deadlocks if encountered under concurrent legacy writes. On application rollback, retain sidecars/triggers while old clients keep writing so revisions remain current; if triggers themselves cause write failures, remove them through a reviewed DB rollback and explicitly reinitialize affected metadata before reenabling the manifest. Do not drop metadata while serving the new route.
