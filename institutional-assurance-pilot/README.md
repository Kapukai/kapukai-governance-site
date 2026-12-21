# Kapukai Institutional Assurance Pilot

The public pilot lets a visitor follow a discrepancy from a fictional notice through a payment receipt. No installation, identity, checkout or production account is required.

- [Production pilot on Vercel](https://kapukai-assurance-pilot.vercel.app/pilot/)
- [Pilot rules and privacy](https://kapukai-assurance-pilot.vercel.app/pilot/rules/)

## Release boundaries

Serve the contents of `public/` at the Vercel project root. All app dependencies stay under `/pilot/`. The main entry is `/pilot/index.html`. The site uses static files, including on-device PDF processing. There are no server functions. Keep the Studio owner controls, source sessions, identity data, receipts, inbox data, unpublished artifacts and server credentials outside this project. Hashes in `public.json` identify the tested release. The five guest pages use a shared set of gold K icons and separate Open Graph cards. The Vercel mirror uses its own URLs until the branded routes pass verification.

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
