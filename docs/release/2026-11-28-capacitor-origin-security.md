# Android origin-proxy security repair

A full native-wrapper audit confirmed GHSA-rvm3-566m-v7fv: @capacitor/android7.x before7.6.9 can load remote content under the app origin through its internal HTTP proxy. This is a release blocker even though the Node API production dependency audit is clean.

Pin Capacitor core/android/cli to the patched7.6.9 line; preserve package IDs, private URLs, minSDK26(Android8), signing logic, native alert plugin, branding and screens. Add root and canonical wrapper lockfiles, use npm ci and fail native build CI on high/critical dependency advisories. Resolving the current patched CLI dependency tree also removes vulnerable node-tar versions. No audit result is ignored or waived.

Both local complete dependency audits after locking report0 vulnerabilities. Exact-source Android compilation/signature checks are still required before offering replacement APKs. Previous7.4.3 APKs must not be treated as final test candidates. Installation/updates and physical notification delivery remain unverified; authorized signing material is an independent owner prerequisite.

No remote migration, production deployment, data deletion, paid provider, Firebase or design change. Rebuild private staging wrappers and preserve existing app data. Do not roll back to the vulnerable SDK to resolve an unrelated test failure.
