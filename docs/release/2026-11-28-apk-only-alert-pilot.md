# APK-only alert pilot — not notification acceptance

Owner decision: the APK must work without an additional distributor application. No Firebase, FCM, paid service, public endpoint or new backend migration is introduced.

This candidate adds an optional native Capacitor plugin for the two exact private staging application IDs. An explicit button starts a foreground data-sync service for at most 30 minutes of background polling. Android shows an ongoing notification with Stop. The existing visible-app polling remains unchanged; native polling pauses while visible. Delivery checks its existing authorized offers/jobs APIs every 10 seconds, Kota checks authorized notifications every 30 seconds. These requests consume the existing free Worker quotas: restrict concurrent pilot sessions and monitor quota usage before expansion. There is no delivery guarantee, background GPS, driver availability override or remote push provider.

Android 8+ is retained. Android 13+ requires notification consent. Android 15 foreground-service time limits, OEM battery restrictions, Doze, force-stop, offline behavior and user-stopped services can interrupt alerts. Force-stopped applications cannot be promised delivery. A physical pilot must verify latency, battery and offer-expiry behavior; this source change is not a passed closed-app notification gate.

Private HTTPS origins and application IDs are fixed natively. Redirects are rejected. Existing WebView session cookies and server-verified session identities authorize API requests. JWTs remain in memory; a changed account stops delivery. Guest order access uses the existing same-origin guest secret read natively, never sent as bridge arguments. AndroidKeyStore AES-GCM encrypts native context and bounded hashed deduplication state. Notification text is generic. Account changes await native stop before altering authentication. No private content is placed in Android notifications or diagnostic logs.

Only generated standard MainActivity projects are modified by the installer; custom activities fail for review. Existing branding, signing configuration and package identities are preserved. Unsupported browsers and older APKs show no new native buttons.

## Evidence and remaining acceptance

Five focused Node tests verify unsupported clients, secret-free bridge context, pending-start cancellation, permission-failure UI and idempotent package-restricted installation. These are simulated component tests. Exact-source Gradle compilation and full regression results must be recorded separately. No physical-device PASS is implied.

Before enabling for beta distribution, test on Android 8 and a current Android version: grant and deny permission; start/stop; background and swipe-away; screen lock/Doze; 30-minute expiry; app restart; sign-out and immediate account switch; Access expiry; network loss/reconnection; duplicate events; low battery; notification taps; active offer deadline; foreground-only GPS freshness. Confirm no previous-account notifications after sign-out. Measure request quotas and battery consumption. Stable signing and actual account access remain independent prerequisites.

Rollback: revert this scoped PR and rebuild the same authorized staging package/signer. Stop the native service before installing a rollback build. No database migration or production change is required. Preserve existing app data.
