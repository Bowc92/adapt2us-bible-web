# Bible public distribution lineage
**Architecture reconciliation — 2026-12-13.** Target design, not a production audit. Historical references are not competing product requirements. Current owner decisions and framework v1.1 govern.

Reviewed web/PWA distribution of Bible runtime. Preserve Scripture licenses and existing offline reading/study/journal/audio, sermon and fellowship requirements; actual parity and sign-in require testing. Do not publish private app source, private journals, user content or account secrets. Existing public distribution must stay functional during reviewed updates.

## Recovered architecture (Mermaid reconstruction)
```mermaid
flowchart TD
 A[Web or mobile reader] --> B[Reviewed Bible web release]
 B --> C[Offline reading and local notes]
 B --> D[Approved shared account adapter]
 D --> E[Scoped opt-in sync]
 B --> F[Verified release manifest]
 F --> G[Deploy tests and rollback]
```

## Historical register references
- Product requirements recovered from later conversation and architecture records; not a distinct row in the October/November 56-entry register.

These are scoped summaries and reconstructed diagrams, not a complete verbatim chat export. Retain original documents and existing repo architecture, test evidence, source, branches and licenses. Recover unavailable files in authorized private staging; never infer a source migration or current runtime readiness from this record. No production writes or paid resources. Product-owned data and independent operation take priority; use versioned authenticated adapters.
