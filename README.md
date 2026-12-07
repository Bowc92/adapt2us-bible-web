# ADAPT2US Bible — web

Read, understand, reflect and pray. Scripture unchanged; the reading experience adapts to you.

By ADAPT2US Ministries. Scripture: World English Bible (public domain, ebible.org).

- Works offline after first load (service worker caches the app shell and each book as it is read).
- Installable to the iPhone home screen (Safari: Share, Add to Home Screen).

© ADAPT2US Ministries. App code not licensed for reuse without permission.

## Reading and accounts

Use the [GitHub Pages edition](https://bowc92.github.io/adapt2us-bible-web/) for Scripture, study, and notes stored in your browser. Reading is available to guests.

Hosted accounts use the separate ADAPT2US Bible server. To create an account or sign in, open the current Bible server address provided by ADAPT2US Ministries. The GitHub Pages address does not host the account service. Sign-in on the hosted server uses an email address and password.

## Search update — 2026-12-06
WEB all-word, exact phrase and wildcard search, testament filter, exact verse deep links, asynchronous search race protection, scoped cache and full 66-book precache. This public update intentionally uses the existing WEB corpus; the private full-study release has additional data not transferred to this repository yet. No private server code or personal data is published.

## Dual-translation release
66-book WEB and 66-book public-domain BSB corpus, all-word/exact/wildcard search in either or both translations, testament filter, BSB chapter reader and verse links. BSB attribution: data/corpus/bsb/manifest.json. All 67 BSB files matched the canonical private release Git blob hashes. Full interlinear and other study datasets remain staged in the private source and have not been published here.

## Creative Bible Studio
Open `assets/studio.html` from the Bible header, Search, or a chapter. Independent SVG and Pointer Events journaling with pen pressure, highlighter, text, Scripture cards, local photo import, shapes and snapping, movable objects, multiple personalized Bibles, cover decoration and 3D preview, paper/ruling, colored folders, custom and curated paths, reading streak, browser print/PDF and JSON export/restore. Studio storage is local IndexedDB, independent of the earlier typed journal. No third-party runtime packages, no account sync, no paid services. See assets/STUDIO-NOTICE.txt for limits. Live Pages/device testing not yet verified.

## Creative Studio R5
Actual upstream Perfect Freehand 1.2.3 MIT source, full chapter page creation, object editing/duplication, encrypted local backup, optional user-provided HTTPS PocketBase snapshot service. Server code is in the private repository and is not deployed. Multi-step studio operations disable the main workspace to prevent concurrent editing during transfers and restores. See `src/vendor/perfect-freehand/UPSTREAM.json` and `assets/STUDIO-NOTICE.txt`. PDF import, complete public original-language corpus, native versions and real device testing remain pending.

## Sermon & Fellowship
Open Church from the header. Explicit microphone consent, browser speech recognition or optional loopback-only local Whisper, verified WEB references, extractive teaching excerpts and dated private journal entries, optional approved church room chat and sharing. Browser capture stops when hidden; local Whisper requires separate setup. Church rooms require a separately deployed PocketBase server. No audio is published or shared automatically.

## Owner-approved ecosystem and live access
ADAPT2US → ADAPT2US Ministries → ADAPT2US Bible. See [architecture lock v1.0](docs/ARCHITECTURE_LOCK.md). The designated public release URL is https://bowc92.github.io/adapt2us-bible-web/ and the interim ministry landing page is https://bowc92.github.io/adapt2us-bible-web/ministries/. These are deployment targets, not proof of current live availability. The private master and public release are distinct code snapshots; do not overwrite one with the other. Local and deployed origins have separate browser storage. Export a backup before switching origins.

### Run the exact public release locally
```sh
git clone https://github.com/Bowc92/adapt2us-bible-web.git
cd adapt2us-bible-web
python -m http.server 4173 --bind 127.0.0.1
```
Open http://localhost:4173/. Pull updates with `git pull --ff-only` and refresh. No paid services or internet redirect required for local startup.
