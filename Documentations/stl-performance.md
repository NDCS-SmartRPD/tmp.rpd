# STL performance instrumentation

Open the browser console after loading a mesh or downloading a case:

```js
console.table(window.smartrpdPerformance);
```

The latest 200 entries are kept in memory. Nothing is uploaded. For subsequent
console logging, set `window.SMARTRPD_TIMING_LOGS = true`.

Entries include response-header latency, remaining body transfer plus JSON parsing,
upload transfer/total, mesh CPU stages, viewer loading stages and case ZIP
preparation. API response IDs correlate with server timing logs after the API is
deployed. Query strings, URL fragments, numeric case path segments, request bodies,
file names, and file bytes are omitted. Body transfer and JSON parsing share a
timer to avoid copying large STL responses merely for diagnostics.

`timedFetch` delegates to the current global fetch, retaining case access checks
and read-only share-token behavior. It does not install a global fetch wrapper or
change the API origin. The default live origin and existing
`window.SMARTRPD_API_BASE` override remain available.

The companion API adds a bounded, transaction-safe MySQL pool and server timing
headers without changing Unity's JSON/base64 contracts. See the
[API rollout and validation guide](../../smartrpd-api/docs/stl-performance.md).

The development API mismatch was resolved by deployment
[52134262902](https://github.com/NDCS-SmartRPD/smartrpd-api/actions/runs/52134262902).
Development now provides the access/sharing routes, schema, timing headers and
transaction-safe pool. The production API and published website deployments were
not changed.

The deployed dev API passed 56 synthetic checks, including real-MySQL transaction
isolation. The published frontend and this local frontend each passed five browser
journeys against dev in isolated sessions, with production API requests blocked.
The licensed Unity engine smoke passed seven checks. After the user installed the
approved DLL package, the actual editor application passed 29 Play-mode checks
against dev with no runtime or exit errors. These covered actual login/case-list
UI, all membership roles and outsider denial, original/raw/slot STL parsing,
save/readback, share read-only access, cross-case/write denial, rotation/revocation,
logout, and a managed-to-native DLL call. Sharing assertions used UnityWebRequest
inside Play mode. The prior missing-angle API fix remains deployed on dev; local
Unity now handles the optional empty-case tooth-data 404 without a global error.
The editor's original DB configuration was restored byte-for-byte and synthetic
fixtures, credentials, and the temporary harness were removed. Clinical AI and
representative large-scan performance remain separate validation tasks. Live
deployment remains on hold. See the
[development validation report](https://github.com/NDCS-SmartRPD/smartrpd-api/blob/dev/docs/development-stl-rollout.md).
