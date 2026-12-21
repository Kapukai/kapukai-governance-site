# Kapukai Form Studio • National directory

[Open the public directory](https://kapukai-forms.vercel.app/forms/). The independent release at /forms/ is a single static page. It includes the map, directory, historical source listings and page logic. There is no applicant database, credential, conversion pixel or case form in this release. Search fields are local. Public website requests and external destinations remain subject to their own access logs and policies.

## Available routes

| Destination | Scope |
|---|---|
| [Washington County, Oregon](https://kapukai-forms.vercel.app/forms/#washington-or) | An explicit county selection can open the separate parenting-time draft interview. Review required. |
| [Multnomah County, Oregon](https://kapukai-forms.vercel.app/forms/#multnomah-or) | Official forms and court help. |
| [Hillsborough County, Florida](https://kapukai-forms.vercel.app/forms/#hillsborough-fl) | Forms clinic, clerk and research. Local generation is off. |
| [Chatsworth, California](https://kapukai-forms.vercel.app/forms/#chatsworth-ca) | State form help and local courthouse. Local generation is off. |

## Release controls

1. Protect filers first. Keep personal information out of the map. An address or a state alone cannot select a local drafting workflow. Verify all four links and the Washington state to Oregon transition. Court and procedure review takes priority over additional reach.
2. Keep other services independent. Only the existing interview requires its own deployment. Test the map with networking disabled. A court site or interview outage can prevent an external visit while all 51 state and D.C. routes remain browsable in the loaded page. The local tests do not measure external availability or legal sufficiency.
3. Reproduce with Python, Playwright and Chromium. From court-forms run `python3 -B checks/public_test.py` using the Playwright browser or set CHROMIUM_PATH. Use the unmodified public file as input. The test checks linked research inventories, layout, touch and keyboard navigation, local search, scripts, cookies and unintended requests. Update inline script digest pins after reviewed code changes.
4. Deploy only vercel.json and public/forms/index.html to the isolated kapukai-forms Vercel project. Confirm both source file IDs, public URL, route behavior and destination, then publish the matching HTML to the separate branded host. Never reroute the main domain to this isolated module.
5. The release manifest records the Vercel publication and the unresolved branded installation. Check both slash and short URLs and test the interview link before advertising the branded path. Preserve any existing directory on conflict. If correction is needed, pause affected promotion, verify the exact artifact and correct only this scope. Do not roll back other applications.

The release adds no automated filing, case monitoring, legal approval, sponsored AI, signing, outreach or production changes to the existing interview. The public map is an independent prototype. The snapshot is dated December 21, 2026.
