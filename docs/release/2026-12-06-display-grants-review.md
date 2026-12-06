# Restricted pickup display permission review

Target verified against the configured Kota staging compute: young-bird-19918639 / br-restless-dew-zagey7le / neondb. Before deployment, the new display projection required four shop columns that the trusted source role could not read. Without this additive permission the optional display change would have blocked the core source lookup.

After explicit root review, applied only SELECT(name,address,pickup_lat,pickup_lon) on public.kc_shops to existing kc_delivery_bridge. No table-wide grant, no customer contact grant, no insert/update/delete, no new role or credential. Actual role remains NOSUPERUSER/NOBYPASSRLS. Four grants read back true; customer_phone SELECT and shop name UPDATE privileges remain false. The actual restricted role successfully projected the shop display columns; customer_phone LIMIT0 query was denied. Shops27/orders126 before and after, no hosted rows changed.

Local restricted-role fixture reproduced42501 before the grant, then read the real fixture shop name after; customer phone read and shop update remain denied. Five DB/config tests pass. The previous GPS fixture initialization repair also required explicit pre-migration fixture selection in the two tests that own those migrations: all10 dispatch/GPS cases passed without disabling assertions. CI at the final source remains a separate gate. No merge or deployment performed here.

Rollback permission file documents column REVOKE only after reverting the display projection. Do not revoke while the deployed source requires these columns.
