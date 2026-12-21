# The Court Report • FY 2026

Kapukai Governance Lab publishes this standalone viewer at the intended route `/court-report/`. It uses U.S. Courts annual Judicial Business tables C, C-2 and C-3, FY 2021–2026. The 94 district rows reconcile to six annual totals. Counts describe filings. They cannot establish outcomes or causation. Use **What changed?** for source-linked context and **U.S. Courts** for the tables.

## Present

Open the route for a 60-scene, 30-minute loop or append `?brief=1` for the eight-scene, 80-second brief. Music starts on demand. Press M for music, F for full screen, Home to return to the first slide, Space to pause, and arrow keys to move. Check the music menu for themes and volume. Viewers opening a link each have their own playback clock. In a Zoom meeting share only the player window and include computer sound for a synchronized group presentation.

## Provenance and boundaries

This is the public selection of edition 18. Data, artwork and the music bank are local to the release. The score and its synthesized instrument tones were created with AI assistance for Kapukai. Common Ground has eight half-hour themes with six arrangements. Still Waters is the alternate two-minute loop. The Morning Record accompanies the brief. No third-party song recordings, sample packs or music services were used. This provenance does not guarantee exclusivity or acceptance by any platform. Typefaces retain their OFL notices. Map boundaries use U.S. Census data via U.S. Atlas 3.0.1.

Only the 28 files under `public/court-report/` are served. No operator interface, research rotation, user records, external analytics or credentials are required. The page is publicly accessible and asks search engines to leave it unindexed. Vercel serves the review address. The separate nginx installation owns the branded route. No AWS deployment, email, database, DNS or webserver configuration changes are required.

## FY 2026 social preview

The gold K appears in the viewer header and favicon. The 1200 × 630 JPEG in `channel/court-report-fy2026.jpg` is an AI-assisted editorial illustration, and the Sources panel links to Join. Data edition 18 and all playback files are unchanged. This candidate needs separate preview and branded-host verification. Prior deployment receipts belong to the base commit recorded in the manifest. The initial installer intentionally preserves any different existing site.

## Verification

Run `node --test tests/*.test.mjs` with Node 22+ and `python3 -B -m unittest test_install.py` on Linux. The report validates the data, renderer and chart styles before drawing. Music loads separately. The edition check repeats each minute against the same host. Publishing a newer Vercel build alone does not update the branded copy. A new edition requires checking the figures, notes, version, linked source rows, audio and checksums again.

## Initial install from the trusted Mac

Use the reviewed release manifest and the matching installer. Run `bash install.sh --publish` from this directory. Preflight validates the SSH destination, existing homepage, unused route and complete Vercel release. Only a new directory can be installed. A different existing directory is preserved. Verification failure rolls back just the newly installed release if its identity and bytes still match. Use `bash install.sh --verify` if the connection drops. Keep the timestamped receipt and check playback at the branded URL in a signed-out browser before distributing it. `--check-only` runs without installing. Never paste an SSH key into chat.
