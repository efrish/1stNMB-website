# Development contact inquiry schema

`lib/db/src/schema/contact-inquiries.ts` is the development schema source of
truth. `0002_contact_inquiries.sql` is an additive reference migration that
creates only the new `contact_inquiries` table and its indexes. It never alters
`applications`, updates existing rows, or adds startup DDL.

The table keeps the opaque reference, idempotency and payload hashes, immutable
contact/consent data, and server-owned `consent_recorded_at` timestamp. CRM,
notification email, and borrower confirmation delivery bookkeeping is separate
per-channel status/attempt/error state. Error values are stable safe
categories, not upstream response bodies or secrets.

The API writes the contact row before attempting any delivery. Unique
constraints on `reference` and `idempotency_key_hash` provide the atomic
insert/replay boundary. Delivery claims use conditional status and attempt
updates; a stale or lost claim is quarantined and is never automatically
resent. Only an explicit CRM HTTP 429 rejection is eligible for bounded
development-worker retry.

The reference migration is not automatically applied by API startup. Apply it
only through the user-authorized development schema workflow; do not use
production credentials or run a live submission as part of tests.

Before any contact CRM delivery is enabled for a release, the CRM receiver
owner must review and publish the additive `type: "contact"` branch described
in `crm-webhook-receiver.md`. That branch must preserve loan validation and
accept optional contact `lastName`/`phone`; this workspace reference does not
deploy or verify the external receiver. Set `CRM_CONTACT_WEBHOOK_URL` only
after that approval; it enables truthful optional-key omission for approved
contacts. `CRM_WEBHOOK_URL` alone must not enable contact sends.