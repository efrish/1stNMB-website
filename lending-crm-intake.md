# Signed lending intake — staged, not published

For the current typed-offer fields, see [dscr-sender-contract.md](dscr-sender-contract.md).
The signed transport below remains in use; the historical check counts at the end
predate the latest integration.

This replaces lending delivery to the old webhook. It does not change the
separate Contact integration or the existing Gmail notification configuration.
Do not enable delivery until the receiving CRM owner confirms the stable public
URL and matching deployment secret in both applications.

## Configuration

- `CRM_BASE_URL`: stable HTTPS CRM base URL, without credentials, query, or fragment.
- `CRM_INTAKE_SECRET`: shared deployment secret, configured through Secrets only.

The existing deployment connection is reused; no new credential is required by
the typed-offer update. Old webhook settings do not enable the signed
lending adapter. Never put the secret in browser code, files, logs, URLs, or JSON.
No settings, production database schema, or published deployment were changed.

## Wire contract

POST to the configured base URL plus `/api/integrations/1stnmb/leads`.
Redirects are not followed. Timeout is 10 seconds.

Headers:
- `Content-Type: application/json`
- `X-1stNMB-Timestamp`: current Unix time in seconds.
- `X-1stNMB-Nonce`: 48 hexadecimal characters from 24 cryptographically random bytes.
- `X-1stNMB-Signature`: lowercase hexadecimal HMAC-SHA256 of
  `timestamp + "." + nonce + "." + rawJson`.

Serialize once; sign and send the identical JSON string. Every outbound attempt
generates fresh authentication values, retaining the same submission ID and
original server submission time.

Required payload: `submissionId`, `formReference`, `submittedAt`,
`borrower: { firstName, lastName, email, phone }`, `requestedLoanAmount`,
`purpose` (`purchase` or `refinance`), and `source`.

Optional supported objects:
- `property`: address lines, city, state, postal code, property type, estimated value,
  and `rentalDetails: { monthlyRentalIncome, unitCount }` when known.
- `campaign`: name, source, medium, term, content, derived from known UTM fields.
- `tracking`: server-owned form/schema strings plus allowlisted, bounded
  `landingPath` and sanitized `referrer` strings, never arbitrary nested input.
- Typed offers and recorded consent/occupancy evidence use the explicit fields
  documented in `dscr-sender-contract.md`; unknown historical evidence is omitted.

Only explicitly selected fields are sent. SSN last four, income, employer,
employment history, liens, freeform notes, raw attribution URLs, and arbitrary
request data are excluded. Whole legacy addresses remain a single address line
when there are no separately collected address components.

Both standard application forms collect purpose and a positive requested amount.
For compatible historical long-term purchase records only, the adapter can
derive amount from a valid purchase price minus a valid down payment. Missing
purpose/amount/reference or invalid mapping is held for correction; it is not
filled with fabricated values. Historical rows without a public reference remain
blocked pending manual reconciliation. Existing legacy retry-cutoff safeguards remain.

## Delivery and recovery

The database row is saved before notifications or CRM delivery. Team Gmail
notification still uses the existing configuration and recipient. Hard-money
borrower confirmation remains enabled; standard forms retain their existing
team-only behavior. A CRM failure cannot remove the row or suppress its email.

- 200: previously accepted submission, success.
- 201: newly created lead, success.
- 400: permanent payload error.
- 401: configuration/authentication correction required, no automatic retry.
- 409: explicit nonce/authentication conflict; eligible for re-signing and retry.
- 429: explicit rate-limit rejection; eligible for retry.
- 503: configuration/owner unavailable; held until correction and manual recovery.
- Other 5xx, timeouts, connection failures, or uncertain completion: ambiguous,
  no automatic resend. Reconcile with the CRM owner by stable submission ID first.

Retries use atomic claims, fenced completion, bounded attempts, and backoff.
Each channel retains separate status, attempt count, timestamp, and sanitized
error categories. Upstream response bodies are not logged. SMTP uncertainty is
also held rather than blindly resent. When new CRM configuration is absent, its
retry worker makes no delivery requests or failure-alert sends.

## Submission idempotency

Standard submissions require a persistent `Idempotency-Key`. Its database hash
is scoped to the application endpoint, never to mutable body fields. The payload
hash includes application type. Matching replay returns the original receipt
without another insert, email, SMS, or CRM send; changed details return 409.
Unique-key races are reconciled against the original record.

Hard-money's historical raw-key hash and existing duplicate protection remain
unchanged, so previously persisted keys still match after an eventual release.

The standard-form browser stores only key/hash/status/receipt in session storage,
not borrower details. Synchronous guards prevent double clicks. Uncertain
outcomes retain the key and block changed-payload resets. Inaccessible/corrupt
storage fails closed with visible guidance. Starting another application after
a confirmed receipt requires an explicit action.

## Verification boundaries

Automated backend tests mock database, SMTP, and HTTP transport. Browser smoke
tests intercept submission endpoints and must not send real borrower records or
notifications. Passing those tests does not prove live CRM ownership, credential
agreement, persistence, or receiver-side deduplication. Those require a separately
authorized controlled delivery after both deployments are configured.

### Historical baseline checks (before the typed-offer update)

- Full workspace type checking passed.
- API suite: 109 tests passed.
- Website suite: 84 tests passed.
- Isolated migration suite: 16 tests passed.
- Attribution checks passed.
- Website and API production builds passed with their build-time environment.
  The bare workspace build requires artifact PORT values; the application builds
  were verified explicitly without changing saved environment settings.
- Desktop (1440 × 1000) and mobile (390 × 844) smoke checks passed.
  Mocked standard submissions verified receipt persistence, same-key retry,
  changed-payload blocking, and one-request double-submit protection while the
  response was held. All three lending pages received responsive layout checks.
- No publication or live CRM/email test occurred during that baseline validation;
  existing Gmail configuration was not changed.