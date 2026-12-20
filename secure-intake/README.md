# Kapukai secure evidence intake — release candidate v1
**Status (2026-12-20): locally tested; production acceptance blocked; real submissions CLOSED.**
No existing production routes, database tables, DNS, hosting settings, or paid resources changed.

## Existing infrastructure audited
- Evidence Core Supabase project `ybowrrnoioytdhdlsdxt`: healthy, existing private `kapukai_switchboard` schema (11 RLS-enabled tables); no evidence-intake storage buckets or functions. One confirmed Auth account counted, not inspected. Existing private tables deliberately unchanged.
- Existing private-evidence Vercel project: ready production deployment, SSO protection. No new deployment or project created; incremental billing headroom unverified.
- Governance Site source and existing structural matrix: audited. The matrix analyzed browser-held material without durable custody. Candidate reuses its deterministic analyzer with receipt IDs, reviewed text extracts and explicit unverified-lead submission.

## Candidate
- `public/intake/`: registration and confirmed account sign-in, invite-only membership, consent, original bulk delivery, SHA-256 receipts and verified downloads, audit history, manual/classifier-assisted defect leads. Session tokens in memory only. Closed or missing gate fails closed. Synthetic mode accepts only fixture filenames and exact known hashes; self-registration refused in synthetic mode.
- `db/install.sql`: separate schema, default closed, private tables with RLS and no client table grants, narrow RPC interfaces, session and member checks, owner-scoped reads/writes, original bytes with server-generated SHA-256, idempotency, server time, consent versions and audit events. Tenant for this MVP is a single verified account, not a multi-user institution. Original storage uses transactional bytea for the bounded pilot rather than provisioning a bucket. 8 MiB/file, 20 files/40 MiB/account, 200 leads.
- `vercel.json`: candidate static hosting and security headers. Set Root Directory to this candidate folder for an existing permitted protected preview, output `public`. Do not change existing project production settings. Brand route is prepared as `/intake/`; do not modify DNS or route production until approval. Existing site can integrate folder with its own build, preserving all current routes and protections; verify existing host configuration first.
- `tests/`: fabricated PDF, PNG, silent WAV, fixtures and local SQL tests.

## Local test receipt
Run `npm ci && npm test` in this directory. Result: 3/3 tests passed with actual local PostgreSQL engine (PGlite 0.6.3). Independent simulated Auth user/session identities tested with closed/anonymous rejection, required consent, exact hash, synthetic allowlist, replay/idempotency, byte-for-byte round trips, cross-account read/classification denial, direct writes denied, unconfirmed identity and incorrect session, withdrawal restrictions and matrix conflict/source links. Local browser test script supplied (`python tests/browser_smoke.py` after installing Playwright and Chromium), not executed successfully here: Chromium executable unavailable. Node syntax check passed. These are not live provider acceptance tests.
Managed transactional schema/security-test request was declined. No live database migration applied, no provider accounts provisioned; production registration and evidence submission remain unavailable. Do not retry or bypass the declined action.

## Release gate — NO real evidence until every applicable item passes AND Christine approves
1. Review migration, provider API exposure, grants, schema cache and provider session semantics. Authorize migration and exact cost boundary; deploy in closed mode only. Verify existing Switchboard and governance flows unchanged.
2. In an authorized synthetic window, provision two new test-only confirmed Auth accounts separately, explicitly enable synthetic memberships, allowlist only these exact fixture digests:
   - PDF `0b6e599c6a432eb5a09845cba0e5a43d773003fa73e061ae6d394208668b9eb0`
   - PNG `f78f85d57f3f0d7080f2b9b7decdfbac8fa56f88e2857fe04c8daea119424752`
   - WAV `c726d333dd159a31423f3480dbb1c5c4a9dfcd30efe1f7e12ade390dc92e8908`
   Test through actual Supabase Auth/HTTPS/RPC and protected Vercel preview. Validate signup email verification (in separately authorized isolated auth test), sign-in/out, session revocation, password recovery and abuse controls; direct API anonymous, nonmember, cross-tenant list/read/download/classify, forged hash, rejected arbitrary data, original-byte round trips, quotas, duplicate receipt, withdrawal, logging, closed gate and existing flows. Never use real evidence. Close immediately after testing, revoke test sessions and memberships, preserve synthetic test receipts.
3. Before real use: add upload quarantine and malware/active-content scanning, rigorous file validation, rate/global limits and budget cap, incident response and alerts, independent audit review, backup/restore validation, retention/deletion/export policy and consent disclosure, account recovery/MFA policy, access review and operator procedures. No automated OCR/transcription, independent reviewer sharing or court submission yet. Database administrators retain privileged access; audit is append-only for client roles, not externally immutable. A hash establishes received byte integrity, not truth or court admissibility.
4. Confirm production cost and obtain Christine's explicit real-evidence release approval. Deploy only the reviewed path, verify branded route and all regressions while closed, then enable invite-only real mode on the server and approved memberships. Do not promote synthetic test data.
5. Emergency stop: authorized database operator flips mode to closed, then verify status and upload failure. Preserve originals and logs, no destructive rollback. Existing production remains untouched.

No new charges were authorized or incurred by this local candidate work.
