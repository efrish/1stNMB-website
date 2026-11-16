# Contact and policy launch review

This stage is for development review. Do not publish it until the business
owner has approved the policy drafts and the contact receiver contract.

## Contact delivery

- A contact inquiry is saved independently of loan applications before any
  delivery is attempted. Its receipt confirms storage, not email or CRM delivery.
- Visitor email, team email, and CRM results are tracked independently. The
  admin contact view is read-only and excludes personal message/contact details.
- Contact CRM delivery requires an explicitly approved `CRM_CONTACT_WEBHOOK_URL`.
  The existing loan webhook is deliberately not a fallback. The receiver owner
  must first approve and implement the contact branch described in
  `../../crm-webhook-receiver.md`; optional phone numbers and last names must
  not be fabricated to satisfy the loan contract.
- Only a recorded CRM HTTP 429 rejection can be retried automatically. Unknown
  outcomes, stale sending claims, and SMTP uncertainty need reconciliation with
  the receiving service before any manual resend.
- An interrupted process can leave a saved record at `pending` with zero
  attempts. That is visible to administrators, but is not automatically resent.
  Do not interpret a missing confirmation email as a failed database save.

## Schema and runtime

The additive contact schema is in `../../lib/db/src/schema/contact-inquiries.ts`.
The SQL reference and deployment notes are in
`../../lib/db/drizzle/contact-inquiries-migration.md`. No application table
replacement or startup DDL is part of this stage.

The normal API entrypoint starts the existing loan retry worker. Restarting it
can process existing inquiries and trigger real deliveries. In a zero-outbound
review session, use the isolated tests rather than starting that entrypoint or
submitting forms against the real API. Activation needs a separate, safe runtime
review; production schema changes remain part of the owner's Publish flow.

## Policies

Review `LEGAL_REVIEW_CHECKLIST.md`. The Privacy Policy, Terms of Use, and
Accessibility Statement are complete drafts, visibly marked for owner/legal
approval. They are not a certification of legal compliance or accessibility
conformance.

## Search indexing

- API responses receive an `X-Robots-Tag: noindex, nofollow` header.
- Vite development and preview servers send that header for application,
  inquiry, confirmation, and private route families.
- Public contact and legal pages remain indexable.
- The external development-domain edge adds blanket noindex headers even for
  public pages. Compare responses through `localhost:80` to distinguish
  application-owned headers from that development-only protection; do not
  remove the protection or change public metadata to compensate for it.
- The current production website is served by the platform's static handler.
  The Vite middleware does **not** run there. Existing page-level robots metadata
  remains in place, but production static-page response headers need a separate,
  approved hosting change. No unsupported `_headers` file or hosting swap is
  included.

## Safe verification commands

```sh
pnpm --dir artifacts/api-server exec vitest run
pnpm --filter @workspace/fnmb-website test
pnpm --filter @workspace/scripts test
pnpm --dir artifacts/fnmb-website exec tsx src/components/TrackingProvider.test.ts
pnpm run typecheck
```

Browser verification must intercept all contact/loan submissions and private
admin reads before navigation. Use synthetic, contract-complete responses.
The migration tests use isolated PGlite databases; they do not query borrower
records or deliver messages.