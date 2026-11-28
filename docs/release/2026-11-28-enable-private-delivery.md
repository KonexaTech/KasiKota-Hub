# Owner-authorized private courier testing

Owner explicitly requested enabling delivery for tests on28November2026. Production and real payments remain excluded. No migration or authentication bypass is required.

Verified isolated staging: Kota order-sync function exists and is executable by kc_delivery_bridge; no active dispatches at preflight. Delivery verification/outbox/recovery tables exist under delivery_worker and two bicycle drivers are approved. These are prerequisites, not successful driver sign-in or physical delivery.

The protected workflow adds controlled_delivery_mode=preserve|enable|disable (default preserve). After existing exact-source, Access, restricted-role and target preflight, enable explicitly sets the four existing checkout prerequisites: KOTA_STAGING_ROUTING_APPROVED, KOTA_STAGING_DELIVERY_PROOFS_ENABLED, KOTA_DELIVERY_ORDER_SYNC_ENABLED and KOTA_STAGING_DISPATCH_RECOVERY_ENABLED. Existing secret bindings are preserved by Wrangler. A protected actual capability probe confirms the requested boolean after deployment. No application security condition is removed.

Delivery's existing DELIVERY_SOURCE_PROOFS_ENABLED must also be enabled on its private staging project and redeployed, preserving existing bindings and Access protection. This is not public-beta sign-off.

Use clearly labelled TEST shop/customer data, saved accurate shop pickup GPS, measured packaged item weights, captured customer GPS and cash-on-delivery TEST orders. Preserve current R15 fee/R10 unsettled driver entitlement; no real payments/payouts. Only approved available bicycle drivers with fresh foreground GPS are eligible. No eligible driver means queued. Verification/synchronization retain their ownership, ready-state, TEST-order and signed callback checks.

Rollback: run the reviewed protected workflow with the exact current source and controlled_delivery_mode=disable; confirm delivery_available=false. Preserve existing orders/jobs. Inspect any in-progress synthetic delivery before disabling source verification. Do not apply unrelated administrator migrations.
