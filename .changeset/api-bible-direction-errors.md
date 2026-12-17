---
"@faith-tools/bible-sdk": patch
---

API.Bible passages and displays now set right-to-left or left-to-right direction from API.Bible's uppercase `RTL`/`LTR` values. API.Bible 403 errors for unknown or unlicensed Bibles now fail with `unavailable`, and exhausted quotas fail with `rate_limit` without immediate retries.
