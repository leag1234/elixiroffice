# Pinned dependencies and kept upstream defaults

Each entry: what is held, why, the advisory it relates to, and the date to check again (at most 30 days ahead). See `docs/security-process.md` section 6.

| Item | Held at | Why | Advisory | Review by |
|---|---|---|---|---|
| server `request-filtering-agent` | 2.0.1 with `Common/sources/requestFilteringAgent.js` | 1.x does not filter HTTPS. 2.0.1 throws on a blocked address, which crashes the process, so the wrapper turns the throw into a request error. 3.x is ESM only, and neither Jest nor pkg loads it. | GHSA-r3r9-wp5j-pq5g | 2027-01-15 |
| server `docbuilderEnable` | `false` (upstream default `true`) | No ElixirOffice or Nextcloud feature uses the document builder API. | CVE-2026-110385, CVE-2026-113627 | 2027-01-15 |
