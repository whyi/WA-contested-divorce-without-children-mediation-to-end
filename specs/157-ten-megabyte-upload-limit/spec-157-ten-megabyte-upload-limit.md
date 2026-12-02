# Spec 157: Ten-megabyte file uploads

This additive specification supersedes the 2 MiB size requirements in Specs 42,
46, 54, 81, 93, 146 and 147. Historical specifications remain unchanged.

- Default to 10 MiB (10,485,760 bytes) per file, displayed as 10 MB.
- Accept exactly that size and reject one additional byte with HTTP 413.
- Apply to materials, petition/asset sources and response attachments; align
  browser-local counteroffer validation and labels.
- Align environment examples, Compose and AWS configuration. Authenticated UI
  validation continues to use the server-reported limit.
- Do not change file types, page limits, extraction/consent policies or the
  Free 20/paid 100 attachment quotas.

Verify both exact server boundaries and browser upload behavior. Size-limit
verification must not trigger provider analysis.
