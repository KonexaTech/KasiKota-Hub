# Diagnose the reproduced live transfer failure safely

Actual run46185212561 passed real guest checkout and owner preparation, and saved a1000g/R15/R10 quote with a1392m actual cycling route. Delivery job creation was not confirmed. The failed run remains FAIL, not pending acceptance.

Add coarse diagnostics to the existing authorized-owner dispatch response: configuration-independent bridge read, eligibility, signing, upstream HTTP status, acknowledgment and bridge persistence. Only an explicit allowlist of upstream error codes or fixed SQLSTATE/connection codes can be returned. No credentials, URL, SQL text, PIN, arbitrary upstream body or exception message is exposed. Upstream diagnostic JSON reads are bounded to1024bytes and redirects remain rejected. Existing generic errors/statuses and all auth/HMAC/state/role checks remain intact.

Thirteen dispatch/runner tests pass, including bounded/redacted failures and existing SQL/idempotency behavior. Use the next frozen-source actual staging run to determine the failed stage before changing any private credential or permission. No remote migration, credential rotation, production/data change or security bypass is authorized by this diagnostic code alone.
