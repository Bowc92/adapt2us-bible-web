# Unified account web release R21 — deployment notes

The public web application can run from the same HTTPS origin as its verified ADAPT2US account API, or use a trusted HTTPS account API specified in account-config.json (loopback HTTP only for development). A same-origin service must answer GET /api/adapt2us/account/status with JSON containing boolean registrationEnabled. Serve the public distribution only; never expose private repository files, database files, secrets or server administration endpoints.

When the existing account server and app are on separate origins, the deployment operator must set account-config.json origin to the actual trusted API origin and configure the account API to accept the exact app origin. Do not guess the origin or publish a private IP address, credentials or tokens. GitHub Pages serves static files and is not an account server.

## Behavior
- Main account login serves Bible backup, Studio backup and church fellowship; no extra module passwords in the normal flow.
- For unconfigured self-hosted development only, the main account dialog retains the advanced trusted origin field.
- Backup remains opt-in with an encryption passphrase, revision checks and explicit consent.
- Local journals and offline mode are unchanged. Account session remains in memory. A reload or closing the app requires sign-in again. Do not claim individual browser-profile isolation or automatic synchronization.
- Church rooms remain subject to server authorization. This change grants no platform admin privileges.
- Opening tools directly outside the main app requires returning to the main app for account access.

## Release checks
Run npm test and npm run test:browser from this branch. Verify local and public/mobile rendering, a verified user account and a second user, server access controls, sign-out, backup isolation, church memberships and HTTPS/CORS. No live server address or mail setup was supplied. Do not merge or call this production-ready without verifying the actual account service and separate user data isolation. Preserve the existing public URL and do not move or erase local data.
