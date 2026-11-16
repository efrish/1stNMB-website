# Phase 6 schema safety

`lib/db/src/schema/applications.ts` is the development schema source of truth.
The `0001_phase6_inquiry_resilience.sql` file is a guarded, reviewable SQL
reference for the additive Phase 6 diff; it is deliberately not in the
Drizzle migration journal.

## Preflight and dry-run

The read-only preflight is exported from `@workspace/db/migrations` and is
also available through the scripts package:

```sh
pnpm --filter @workspace/scripts run phase6:preflight
```

The command sends one fixed query against `information_schema` and
`pg_catalog`. It does not query `applications`, inspect borrower records, or
execute DDL. It prints one of these states:

- `needs-migration`: the table is present and the missing Phase 6 columns or
  UNIQUE constraints are compatible with the additive migration.
- `ready`: every required column and UNIQUE constraint is present with the expected
  definition.
- `incompatible`: a present column or constraint/index has the wrong type,
  default, nullability, generated/identity metadata, columns, validity, NULLS
  behavior, or name collision.
  A standalone index with an expected constraint name is also a hard failure;
  it is not converted into an `IF NOT EXISTS` success.

The command is a catalog check only. It is not a production migration
executor and has no write path.

The command uses the database already configured for its execution environment.
Do not copy production credentials into development to run it. Production
catalog checks require separately authorized read-only access; this work has
not performed them.

## Migration safety

The SQL reference runs inside one transaction, takes a table lock, validates
every already-present Phase 6 column and constraint/index, and then adds only
missing columns or the two named UNIQUE constraints. It is repeatable once the
objects are present. A same-named object with a different definition, or an
equivalent constraint/index under another name, raises an exception. This
includes a UNIQUE constraint's backing index: ownership by any name other than
the exact required constraint name is incompatible. PostgreSQL aborts the
transaction when that exception occurs, so earlier statements are not committed.

There are no record updates, data backfills, or destructive schema
operations. In particular, the migration does not invent borrower references
for legacy rows. The two uniqueness definitions are PostgreSQL UNIQUE
constraints (the exact shape emitted by the column-level Drizzle `.unique()`
declarations), with default `NULLS DISTINCT` behavior:

- `applications_public_reference_unique` on `public_reference`.
- `applications_idempotency_key_hash_unique` on `idempotency_key_hash`.

The catalog preflight intentionally does **not** scan for duplicate values.
Whether existing values satisfy those unique definitions is validated by
PostgreSQL while building the constraints' backing indexes. A duplicate-value failure
aborts the transaction and must be resolved by the operator; it is not
silently overwritten or repaired by this migration.

## Production application

Production schema changes are applied only by the user-driven Replit Publish
flow. Do not run this SQL reference manually against production and do not add
schema writes to startup, deploy, or retry paths. After the development schema
is verified, publish and review the schema-diff confirmation in the Publish
UI.

### Required publication gates

The guarded reference SQL is **not automatically executed by Publish**. Its
transaction and compatibility checks must not be assumed to protect a
platform-generated schema diff.

1. Obtain an authorized, catalog-only production preflight. Stop on
   `incompatible` or any failed/incomplete check; do not coerce existing objects.
2. Inspect the actual Publish schema diff before approval. It must only add
   the missing reviewed columns and UNIQUE constraints, preserving the
   existing column-level uniqueness representation. Reject any proposed drop,
   truncate, rename, replacement, data update, or unexpected constraint change.
3. Verify transactional application and failure rollback for the actual
   migration mechanism. If that cannot be confirmed, stop publication rather
   than treating the reference SQL's rollback tests as proof about Publish.
4. A uniqueness failure must stop the rollout. Do not delete or rewrite
   existing values to make it pass. Reconcile the incompatibility separately
   with the operator's authorization.
5. After authorized publication, repeat the catalog-only check and require
   `ready` before the controlled live-delivery test.

No startup migration, automatic production writer, or production credential
override has been added.

## API startup gate

The API has a separate **read-only** startup gate. Before `app.listen` or the
CRM retry worker is started, the entrypoint lazily imports the existing
`@workspace/db` pool and `@workspace/db/migrations` preflight, then requires
`status: "ready"` with both `compatible: true` and `complete: true`.

- The gate sends only the preflight's fixed `information_schema` /
  `pg_catalog` query. It does not run the reference migration, DDL, record
  reads, record writes, notifications, or CRM delivery.
- Connection, query, and lazy dependency startup work share one global
  bounded deadline (10 seconds in production). A missing `DATABASE_URL`,
  missing/incomplete catalog, incompatible catalog, malformed result, database
  exception, or timeout fails closed with a non-zero process status. The API
  and retry worker are not started on any of those paths.
- Failure logs contain stable reason codes and catalog counts only. Raw
  database errors, catalog defaults, credentials, and secret values are not
  logged. A late connection/query resolution is cleanup-only and cannot turn
  a timed-out startup into a successful one.
- Independent API starts perform independent catalog reads; the gate takes no
  migration lock and performs no write, so concurrent read-only preflights do
  not serialize or alter one another.
- After a failure, cleanup and the safe audit flush have only a short bounded
  grace interval; the entrypoint deliberately exits non-zero if a pool,
  socket, or cleanup promise remains hung.

### Controlled live-delivery test

Only after the authorized publication has been verified `ready`, perform one
intentional test submission that creates exactly one CRM record. Record the
opaque inquiry/public reference returned by the API and correlate that
reference with the single CRM record; do not use borrower PII as the
correlation key. If the response or transport outcome is unknown, stop and
reconcile by the opaque reference with the operator—do not blindly retry.
This procedure makes no claim that the receiving CRM endpoint provides an
exactly-once guarantee.
