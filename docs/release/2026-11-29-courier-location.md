# Private courier location

The existing customer tracking card now shows an authorized courier position only during collected/enroute delivery, while the approved assigned driver is online and both foreground GPS timestamps are fresh. Kota authorizes the order participant locally before issuing a distinct signed source-tracking request to the fixed private Delivery API. Browser credentials never leave Kota. No schema, grants, identity or paid service changes.

The response contains only position, accuracy and timestamp. Inactive/stale/invalid/unavailable readings are null; ordinary status tracking survives location failure. UI clears position on order/account/visibility changes, ignores late responses after privacy boundaries and expires readings within90seconds. Nothing is cached in browser storage. Foreground location sharing remains explicit; no background GPS or map/ETA claim.

Validation: new PGlite ownership/HMAC/terminal-state/failure/projection tests and real Chromium privacy/expiry test; existing dispatch and proof controls regression tests. Actual driver positions require genuine staging driver access and physical location consent; these automated tests are not live physical evidence.

Deployment sequence: reviewed DeliveryPR47 first, verify exact private source/CI, then Kota. Existing paired credentials are reused without modification. Rollback: revert the location additions through reviewed private-branch PRs; retain all order/job/presence records and credentials. No remote migration.
