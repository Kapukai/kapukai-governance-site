# National Zoom workshop interest list

The public entry point is /join/zoom/. Only the new three-file directory is installed on the branded host. Keep /join/, confirmation URLs, DNS and the old worker unchanged. The Kapukai community Vercel project serves community/public. The limited Zoom signup API accepts the owned workshop alias, community production and branded origins. Never add arbitrary previews to the trusted origins.

## People and priorities

1. Adults decide what email to receive. Never request personal evidence, share room credentials or infer attendance from a signup. Reject missing consent and unselected interests. Protect withdrawal ahead of conversion.
2. Preserve confirmed choices. The new Edge Function validates bounded fields and uses the same rate limits, Postmark brand shell and consent RPCs as Join. One transaction creates the intent and records session preferences. A single registry identity can have multiple independent interests. Changing times requires a fresh confirmation. A request has one idempotency key per unchanged form attempt. Acknowledgement, provider acceptance, delivery and confirmation are separate.
3. Support genuine participation. A single regular 35-minute lab workshop is the anchor. Trial Wednesday 8 pm ET / 5 pm PT for four weeks once the host confirms lab availability. Use Saturday 2 pm ET / 11 am PT for an occasional alternative and only offer pop-ups to people selecting them. Treat times as preferences. Attendance, space, schedule and access remain unconfirmed. The host controls dates, room links and invitations.
4. Minimize operating burden. Keep the existing CRM sync and reconciliation jobs. The private Zoom dashboard depends on the current consent record and the last synced generation. It automatically drops stale, withdrawn, replaced and suppressed interest from confirmed counts. Never replay ambiguous email. The signup path does not require Zoom meeting creation, AWS or a live CRM response. During a CRM delay, keep registrations and hold outreach.

## Operation

Use dashboard.sql in the existing community Supabase SQL editor. Counts for time choices overlap. Only confirmed_interest counts include current active Zoom interest. The exact source and slots live in kapukai_zoom.preferences under the original intent. HubSpot receives the usual community and class topic, no new fields. The source and slots are private to the operator. The original private confirmation link controls its selected topics. Withdrawing classes removes Zoom eligibility. A later general classes confirmation replaces an earlier Zoom preference and needs a fresh Zoom request to restore it.

The registered participant sees a branded 48-hour confirmation request with their choices and the existing 180-day management link. A 202 response includes rate-limited and suppressed submissions. If no mail arrives, check spam and request a new link after five minutes. For a failed, uncertain or stale handoff, the operator checks Postmark by intent and verifies confirmation before closing. A CRM discrepancy stays pending through the existing reconciliation cycle. Check CRM generation, opt-out and heartbeat again. A new valid consent or correction supersedes the prior record without rewriting history. Keep suppression, expired confirmations and review holds out of invitations. Verify provider suppression and current permission again immediately before any separately approved send. No automatic invitations, no guest enrollment, no private case data and no automatic correction of addresses or consent.

## Workshop plan

Use one fictional fact pattern per session. Allow 5 minutes for orientation and privacy, 10 for a public source or timeline demonstration, 10 for the Matrix exercise, 5 for checking a correction at its destination, and 5 for questions and opting into further work.

- Week 1. Who entered the date? Trace a timestamp back to a source with Eagle Eyes.
- Week 2. Who received notice? Identify a failed handoff in the Structural Defect Matrix.
- Week 3. Who can change it? Identify authority, scope and review using an Authority Cell.
- Week 4. What changed downstream? Recheck a second record and leave the issue open if the old value persists.

Compare unique confirmed interest, RSVPs, attendance and successful completion of the fictional exercise separately after four sessions. No baseline or attendance promise. Adjust the second time from participant preferences and actual attendance.

## Verification and recovery

Run node --test community/backend/zoom/signup.test.mjs and python3 -B community/backend/zoom/installer/test_install.py. Run browser.mjs with playwright-core 1.66.1 and @sparticuz/chromium 158.0.1 installed, network mocked. For acceptance.mjs install @electric-sql/pglite 0.6.3 and supply as its argument a local file containing the three current pg_get_functiondef outputs (scoped_request, scoped_token, scoped_mail_result) separated by semicolons. It checks local PostgreSQL using synthetic tables. rollback-test.sql exercises the provider DB and rolls back the fictional request. Expect withdrawn and enqueued=false because the CRM excludes synthetic mail. Never use a live participant as a test. The existing legacy confirmation service handles inspection, confirmation and withdrawal.

The optional AWS CodeBuild specification is an offline verification step only. Do not start or repurpose a paid build for routine signup. Keep releases reversible by detaching the dedicated alias and disabling only this new route if necessary. Preserve all preference history and confirmation/withdrawal URLs. The standalone installer checks for a vacant route, exact file hashes and the unchanged parent Join page, and rolls back a failed new publication.

## Operator record, December 20, 2026

The scoped Zoom RPC, private dashboard, and dedicated public signup function v1 were deployed to the existing community project. Both web origins passed a live no-mail HTTP check. Real email delivery has not been tested. Synthetic consent, duplicate, confirmation and revocation checks ran in a transaction that was rolled back. The existing synthetic filter correctly kept the invalid test address out of HubSpot. Zero test preferences remained. The signed-out Vercel alias and the release deployment served the three verified files. The nginx route returned 404 before the separate installation.

The existing CRM worker runs every minute, with its existing 15-minute reconciliation. The new private observer runs hourly at minute 17. It preserves the original signal, records changes and verifies recovery against the latest subscription and HubSpot synchronization state. Confirmation observed and sync verified are different outcomes. Changed, suppressed, withdrawn or expired records cannot establish mail delivery. The observer has no external messaging action. Run dashboard.sql to inspect aggregate exception history. No new AWS resources were provisioned.
