# Read-only production routing check

First obtain current verified domains through the deployment skill's
`getDeploymentInfo()`. Confirm the deployment is public and both origins appear
in `primaryUrl` / `additionalUrls`. Do not substitute a development URL.
The CLI intentionally requires explicit origins and validates them against the
SEO canonical host.

From the repository root:

```sh
pnpm --filter @workspace/fnmb-website smoke:production \
  --canonical-origin https://www.1stnmb.com \
  --apex-origin https://1stnmb.com
```

For pure JSON suitable for CI or saving outside Git, run directly:

```sh
cd artifacts/fnmb-website
pnpm exec tsx scripts/production-smoke.ts \
  --canonical-origin https://www.1stnmb.com \
  --apex-origin https://1stnmb.com > /tmp/fnmb-production-smoke.json
```

Exit codes: **0** all pass; **1** live failures; **2** invalid configuration.
Live checks are deliberately separate from the ordinary offline test suite.
Do not suppress a failing exit code just because a domain problem is known.

The sitemap determines public coverage (currently 19 URLs). Route metadata
determines raw titles and canonicals. Each sitemap path is tested with and
without a trailing slash, plus the four specified private routes, two deliberately
missing paths and a harmless query-string probe. Both domains are checked.
Public pages must be HTTP 200 and indexable; private pages must have raw HTML
noindex; missing pages must be HTTP 404 with noindex and no canonical. Apex must
first return 301/308 directly to www preserving the exact path and query.
Subsequent trailing-slash normalization is allowed; homepage fallback is not.

Each probe uses sequential GETs only, no credentials, no JavaScript, no form
submission, no retries, a 10-second total timeout, at most four redirects, and a
1 MiB body limit. Redirects outside the two supplied origins are rejected before
contacting them. Output includes timestamps, bounds, requested/final URLs,
statuses, redirect chains and individual failures; response bodies are not saved.

This checks HTTP routing and initial-document SEO, not browser rendering or form
functionality. A failure may indicate deployed content lagging the local source,
not just a routing fault. Report it without publishing or editing domains.
Domain remediation belongs to the existing domain task.

## Observed production baseline — 2026-10-11

Deployment metadata verified a public, successfully built deployment with
`https://1stnmb.com` as primary and `https://www.1stnmb.com` as an additional
verified URL. No deployment or domain settings were changed.

The run starting at 21:23:14 UTC checked 88 probes: **42 passed, 46 failed**.

- **www:** 42/44 passed. Eighteen of nineteen sitemap pages passed both URL
  variants; `/dscr-loans/` and `/dscr-loans` returned the custom HTTP 404 document
  instead of the expected DSCR page. This may be unpublished content; the check
  does not infer the cause. The four private routes, two real missing-page
  responses, and query-preservation probe passed.
- **Apex:** 0/44 passed. The homepage returned 301 to `http://www.1stnmb.com`
  (an HTTPS downgrade, deliberately not followed). The other 43 paths returned
  404 instead of a path-preserving redirect to HTTPS www.

These are detected production failures, not reasons to weaken expectations.
Rerun after separately authorized content/domain remediation.
