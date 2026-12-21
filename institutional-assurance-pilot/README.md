# Kapukai Institutional Assurance Pilot

The public pilot lets a visitor follow a discrepancy from a fictional notice through a payment receipt. No installation, identity, checkout or production account is required.

- [Production pilot on Vercel](https://kapukai-assurance-pilot.vercel.app/pilot/)
- [Pilot rules and privacy](https://kapukai-assurance-pilot.vercel.app/pilot/rules/)

## Release boundaries

Serve the contents of `public/` at the Vercel project root. All app dependencies stay under `/pilot/`. The main entry is `/pilot/index.html`. The site uses static files, including on-device PDF processing. There are no server functions. Keep the Studio owner controls, source sessions, identity data, receipts, inbox data, unpublished artifacts and server credentials outside this project. Hashes in `public.json` identify the tested release. The six guest pages use a shared set of gold K icons and separate Open Graph cards. The Vercel mirror uses its own URLs until the branded routes pass verification.

For the branded route, run `node mirror.mjs`. This recreates the reviewed `branded/pilot/` from the same public files and changes the absolute share and canonical origins. It verifies every output against `branded.json`. The operator installs only that directory on the existing web host after verifying the site identity. No DNS or mail changes are needed. Never copy the Vercel root index to the main website. The install and backup tools are private operator materials.

## Verification

Use Node 24 for `node --test verification/*.test.mjs` after generating the branded directory. The only external network check is explicit. Run `python3 verify-live.py` for Vercel and `python3 verify-live.py https://kapukai.org` after the separate branded deployment. Public server checks compare the bytes and content types of HTML routes, modules and supporting assets without a login. No private records are involved. The signed-out verification result is in `verify-public.json`.

## Consent and learning protocol

1. Reading, the fixed exercise, directory and template review remain open.
2. The adult fictional-record acknowledgement gates evidence selection, drop, paste and local tools. Draft documents are linked next to the click. The version and document digests are bound in matrix-consent.js. Receipts are unsigned and session-local. A self-attestation does not verify age or detect a real document.
3. Optional interest in learning has no access effect and transmits no information. Withdrawal and clearing the session are independent. The schema examples in protocol/ are design fixtures and create no storage.
4. A future transfer, data contribution, research participation, purchase, training use, publication or send requires its own review and appropriate permission. All remain disabled. No one can authorize these actions by clicking through the pilot.
5. Recovery for a serious defect is a rollback to the last verified build. Preserve all private boundaries. Verify the visitor flow, all signed-out paths and the branded host independently before releasing publicity.

Decisions, usage outcomes and funding claims must remain distinct. The public simulation is scripted. A release test measures functionality and cannot establish real-world intervention effectiveness.

## Reopen a correction · December 21, 2026

DEMO-42 now links to /pilot/repair/ from the landing page. The original approved amount is $850. A ledger and its dependent portal show $580 held. A receipt answers whether the person received $850. It does not show whether the ledger owner made the correction or whether the portal propagated it. Treat copied figures as one source for the amount. Keep separate readbacks to verify propagation.

1. A reader can compare the same synthetic proof gates for human, simulated AI and hybrid closing suggestions. No sign-in, payment, private documents, training, cloud services or data submission occur in this exercise. Scripts recompute the checks when the reader changes the example. They cannot observe external records.
2. The reviewer sees the owner, source, review status and prior steps in a disposable local history. Simulated withdrawal pauses work. A recommendation never supplies verification. A missing receipt reopens evidence review. Recheck authority before each change.
3. A portal regression after three checks reopens the portal only. The optional one-shot repair restores the verified value in the fictional portal. It still needs a fresh reviewer read. Exercise roles are simulated in a single tab. This cannot demonstrate reviewer independence, actual benefit or model accuracy.
4. A website failure is isolated from the standalone exercise. The additional AWS Step Functions definitions in aws-rehearsal are separate synthetic fixtures. They assess evidence and never execute a payment or a real correction. No AWS account is needed. Read the included limitations.
5. Software rollback is to the last verified public build, dpl_FDCDp6fCaHdzDWXw4EAXXp7mVcsg. No personal records or external operations are part of this change.

See the on-page primary study by Mesa et al. (mouse epidermis, PMID 30269903), NASA interface guidance §6.3 and NIST AI RMF Playbook Measure 2.4. The biological illustration is conceptual. These sources do not test Kapukai or a claim of human flourishing.
