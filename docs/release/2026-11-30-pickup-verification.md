# Private staging pickup-code and owner-status repair

Live trace: order KC-026B21A3-72F / b13f40fa-b3ab-4218-a6ab-e9e3d27a2fb7 has one Delivery job, 9890648c-4518-4995-971c-8060674224dd, still searching with no driver or proof. Its original transfer and signed callback persisted. The existing driver accepted older synthetic order KC-6C4D0007-EB8 / job 98b220f2-aab6-4b76-9106-c104b372ae09. Owner explicitly instructed us to preserve that assignment and finish it first. Do not cancel, force assignment, duplicate orders or fabricate completion.

Root cause of service error: Kota enabled verification but Delivery's private deployment omitted DELIVERY_SOURCE_PROOFS_ENABLED. Separate Delivery repair retains that switch and tracking in versioned private-staging configuration. Kota preserves authentication/signing and safely distinguishes invalid lifecycle state from infrastructure failure; it never exposes upstream PINs from error responses.

Owner dashboard previously described every order with no permitted owner transition as finished. Ready delivery has no owner completion transition by design; it must instead say delivery pending and wait for verified driver events. Existing backend trigger and role tests remain enforced.

The selected ready delivery now polls its authorized tracking state while visible. It generates/displays the secure server pickup code automatically only after confirmed assignment/readiness. Searching is a waiting state with a bounded ten-second foreground retry. A displayed code cannot be destroyed by repeat taps/reissue. Existing ephemeral-code privacy remains: account/order/storage/visibility changes discard output and late responses; no PIN in local/session storage, logs or notifications. Lost/expired issuance still requires existing audited administrator recovery; no automatic proof reset/reuse.

Local evidence: Worker checks 105 passed/0 failed/2 optional PostgreSQL tests skipped locally; CI provisioned PostgreSQL checks remain mandatory. Chromium proof controls 2/2 passed. Focused pending-state/owner-transition regressions passed. Actual target-order code issuance, pickup, tracking and completion remain NOT VERIFIED until the existing earlier assignment is completed and this target is accepted normally.

Rollback: redeploy preceding reviewed private source; disable proof feature if needed, never bypass verification or change existing records. No schema or production changes. Existing Android wrappers load private hosted UI/API; no signing/package/data change or APK reinstall needed.
