# ADAPT2US ecosystem architecture — OWNER-APPROVED LOCK v1.0
Effective 2026-12-06. Status: LOCKED UNTIL EXPLICIT OWNER REVISION.
Canonical brand: ADAPT2US (numeric 2). This document governs website hierarchy, naming and routing; it is not evidence of legal ownership, incorporation, domain registration or deployment completion.

## Hierarchy and proposed permanent hosts
- ADAPT2US — root / parent website (adapt2us.com).
  - ADAPT2US Ministries (ministries.adapt2us.com).
    - ADAPT2US Bible (bible.adapt2us.com): ministry application, Scripture, journal, prayer, study, church fellowship and sermon tools.
  - ADAPT2US Technologies (technologies.adapt2us.com).
    - ADAPT2US Command Center (command.adapt2us.com): central administration and development.
    - ADAPT2US Investigate (investigate.adapt2us.com).
    - Case Command (casecommand.adapt2us.com).
      - Case Command Pro Se (prose.adapt2us.com).
      - Case Command Professional (professional.adapt2us.com).
    - ADAPT2US AI Builder (builder.adapt2us.com).
    - ADAPT2US FreeGate OS (freegate.adapt2us.com).
  - ADAPT2US Field Services (fieldservices.adapt2us.com): mobile mechanics, RV repair, property maintenance, pressure washing.
  - ADAPT2US Advertising (advertising.adapt2us.com).
Ministries is a distinct governance boundary; website navigation is not a statement of legal ownership.

## Canonical current Bible release routing
- Public source: https://github.com/Bowc92/adapt2us-bible-web
- Private master source: Bowc92/Adapt2us-bible.
- Current designated GitHub Pages address: https://bowc92.github.io/adapt2us-bible-web/
- Interim ministries entry: https://bowc92.github.io/adapt2us-bible-web/ministries/
- Future independent ministries Pages target: https://bowc92.github.io/adapt2us-ministries/ (not provisioned).
- Future root Pages target: https://bowc92.github.io/ (not provisioned or verified).
- Local Bible master preview: http://localhost:4173/; use relative asset, manifest, service worker and app routes so both local and Pages subpath deployments work. Never redirect local/offline startup to the internet.
- Custom domains are proposed, not confirmed registered or deployed. Preserve existing Pages URL and local storage origin; before any future origin change provide export/import and test migration. Never publish private source or user data to create a website.

## Release and change control
Build order: parent website, Ministries, Bible, Command Center, Investigate, Case Command Pro Se, Case Command Professional, AI Builder, FreeGate OS, remaining divisions. Independent sites/repos where appropriate, linked from root; preserve independent security and data boundaries. $0 authorized expenditure. No public release of private repositories or sensitive data without explicit authorization.
All agents and maintainers must follow this hierarchy and canonical URL. Changes to the lock, hierarchy, names, or canonical addresses require explicit Christopher Bowers approval, a version increment, dated change record, and synchronized copies in relevant repositories. A proposed change is not an approved change. Keep existing functionality and source history intact. Deployment, CI, native app builds and live checks must be verified separately and never inferred from commits.
