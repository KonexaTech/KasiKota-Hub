-- Reviewed private QA only: young-bird-19918639 / br-restless-dew-zagey7le / neondb.
-- Needed before deploying the optional shop display projection. No row changes.
-- Existing restricted source role remains non-owner/NOBYPASSRLS.
GRANT SELECT (name, address, pickup_lat, pickup_lon)
  ON public.kc_shops TO kc_delivery_bridge;
-- Rollback only AFTER rolling back the display projection:
-- REVOKE SELECT (name, address, pickup_lat, pickup_lon)
--   ON public.kc_shops FROM kc_delivery_bridge;
-- No table-wide SELECT; no customer contact, financial, insert/update/delete grant.
