---
"@faith-tools/bible-sdk": patch
---

The YouVersion provider now returns an empty list when YouVersion answers an empty collection with 204 No Content, instead of failing with `invalid_response`. It no longer retries rate-limited requests or fetches the browser rejected. YouVersion's 429 has no CORS headers, so browsers see it as a rejected fetch, and immediate retries only add load while the app key is limited. Other network and server errors still retry.
