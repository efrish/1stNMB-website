-- Phase 6 inquiry resilience reference migration.
--
-- This file is intentionally not in the Drizzle migration journal. The
-- applications table in lib/db/src/schema is authoritative for development,
-- and Replit Publish is the only supported production schema application
-- path. This transaction is a reviewable, additive reference for that diff.
--
-- Existing columns and unique constraints are validated before they are
-- accepted. A mismatch raises an error; PostgreSQL aborts this transaction,
-- so no earlier additive statement is committed.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, pg_catalog;

DO $phase6_table_check$
BEGIN
  IF to_regclass('public.applications') IS NULL THEN
    RAISE EXCEPTION
      'Phase 6 requires the existing public.applications table'
      USING ERRCODE = '42P01';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname = 'applications'
      AND relation.relkind IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION
      'Phase 6 requires public.applications to be a table'
      USING ERRCODE = '42809';
  END IF;
END
$phase6_table_check$;

LOCK TABLE public.applications IN SHARE ROW EXCLUSIVE MODE;

DO $phase6_existing_columns$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns AS actual
    JOIN (
      VALUES
        ('public_reference', 'text', 'YES', NULL::text, 'NEVER', NULL::text),
        ('idempotency_key_hash', 'text', 'YES', NULL::text, 'NEVER', NULL::text),
        ('idempotency_payload_hash', 'text', 'YES', NULL::text, 'NEVER', NULL::text),
        ('borrower_email_status', 'text', 'NO', '''skipped''::text', 'NEVER', NULL::text),
        ('borrower_email_attempts', 'integer', 'NO', '0', 'NEVER', NULL::text),
        ('borrower_email_last_attempt_at', 'timestamp without time zone', 'YES', NULL::text, 'NEVER', NULL::text),
        ('borrower_email_error', 'text', 'YES', NULL::text, 'NEVER', NULL::text),
        ('notification_email_status', 'text', 'NO', '''skipped''::text', 'NEVER', NULL::text),
        ('notification_email_attempts', 'integer', 'NO', '0', 'NEVER', NULL::text),
        ('notification_email_last_attempt_at', 'timestamp without time zone', 'YES', NULL::text, 'NEVER', NULL::text),
        ('notification_email_error', 'text', 'YES', NULL::text, 'NEVER', NULL::text)
    ) AS expected(column_name, data_type, is_nullable, column_default, is_generated, identity_generation)
      ON expected.column_name = actual.column_name
    WHERE actual.table_schema = 'public'
      AND actual.table_name = 'applications'
      AND (
        actual.data_type <> expected.data_type
        OR actual.is_nullable <> expected.is_nullable
        OR actual.column_default IS DISTINCT FROM expected.column_default
        OR actual.is_generated <> expected.is_generated
        OR actual.identity_generation IS DISTINCT FROM expected.identity_generation
      )
  ) THEN
    RAISE EXCEPTION
      'Phase 6 found an incompatible existing applications column'
      USING ERRCODE = '22023';
  END IF;
END
$phase6_existing_columns$;

ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS public_reference text,
  ADD COLUMN IF NOT EXISTS idempotency_key_hash text,
  ADD COLUMN IF NOT EXISTS idempotency_payload_hash text,
  ADD COLUMN IF NOT EXISTS borrower_email_status text NOT NULL DEFAULT 'skipped',
  ADD COLUMN IF NOT EXISTS borrower_email_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS borrower_email_last_attempt_at timestamp,
  ADD COLUMN IF NOT EXISTS borrower_email_error text,
  ADD COLUMN IF NOT EXISTS notification_email_status text NOT NULL DEFAULT 'skipped',
  ADD COLUMN IF NOT EXISTS notification_email_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notification_email_last_attempt_at timestamp,
  ADD COLUMN IF NOT EXISTS notification_email_error text;

-- A column-level Drizzle .unique() is a PostgreSQL UNIQUE constraint with the
-- default NULLS DISTINCT behavior. Preserve that authoritative shape; never
-- replace it with a standalone index or a partial predicate.
DO $phase6_existing_constraints$
DECLARE
  applications_oid oid := 'public.applications'::regclass;
  public_reference_attnum smallint;
  idempotency_key_hash_attnum smallint;
BEGIN
  SELECT attnum INTO public_reference_attnum
  FROM pg_catalog.pg_attribute
  WHERE attrelid = applications_oid
    AND attname = 'public_reference'
    AND NOT attisdropped;

  SELECT attnum INTO idempotency_key_hash_attnum
  FROM pg_catalog.pg_attribute
  WHERE attrelid = applications_oid
    AND attname = 'idempotency_key_hash'
    AND NOT attisdropped;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_definition
    JOIN pg_catalog.pg_index AS backing_index
      ON backing_index.indexrelid = constraint_definition.conindid
    WHERE constraint_definition.conrelid = applications_oid
      AND constraint_definition.conname = 'applications_public_reference_unique'
      AND (
        constraint_definition.contype <> 'u'
        OR constraint_definition.condeferrable
        OR constraint_definition.condeferred
        OR backing_index.indisunique IS DISTINCT FROM true
        OR backing_index.indisvalid IS DISTINCT FROM true
        OR backing_index.indisready IS DISTINCT FROM true
        OR backing_index.indnullsnotdistinct IS DISTINCT FROM false
        OR backing_index.indnkeyatts <> 1
        OR backing_index.indnatts <> 1
        OR backing_index.indoption[0] <> 0
        OR backing_index.indkey[0] <> public_reference_attnum
        OR backing_index.indpred IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION
      'Phase 6 found an incompatible public_reference UNIQUE constraint'
      USING ERRCODE = '42P16';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_definition
    JOIN pg_catalog.pg_index AS backing_index
      ON backing_index.indexrelid = constraint_definition.conindid
    WHERE constraint_definition.conrelid = applications_oid
      AND constraint_definition.conname = 'applications_idempotency_key_hash_unique'
      AND (
        constraint_definition.contype <> 'u'
        OR constraint_definition.condeferrable
        OR constraint_definition.condeferred
        OR backing_index.indisunique IS DISTINCT FROM true
        OR backing_index.indisvalid IS DISTINCT FROM true
        OR backing_index.indisready IS DISTINCT FROM true
        OR backing_index.indnullsnotdistinct IS DISTINCT FROM false
        OR backing_index.indnkeyatts <> 1
        OR backing_index.indnatts <> 1
        OR backing_index.indoption[0] <> 0
        OR backing_index.indkey[0] <> idempotency_key_hash_attnum
        OR backing_index.indpred IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION
      'Phase 6 found an incompatible idempotency_key_hash UNIQUE constraint'
      USING ERRCODE = '42P16';
  END IF;

  -- A same-named standalone index is not equivalent to Drizzle .unique().
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_definition
    JOIN pg_catalog.pg_class AS index_class
      ON index_class.oid = index_definition.indexrelid
    WHERE index_definition.indrelid = applications_oid
      AND index_class.relname IN (
        'applications_public_reference_unique',
        'applications_idempotency_key_hash_unique'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint AS constraint_definition
        WHERE constraint_definition.conrelid = applications_oid
          AND constraint_definition.conindid = index_definition.indexrelid
          AND constraint_definition.contype = 'u'
      )
  ) THEN
    RAISE EXCEPTION
      'Phase 6 found a named standalone index where a UNIQUE constraint is required'
      USING ERRCODE = '42P16';
  END IF;

  -- Do not create a second uniqueness definition under another name. This
  -- includes UNIQUE constraints whose backing index has the wrong constraint
  -- owner; only the exact required names are accepted.
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index AS index_definition
    WHERE index_definition.indrelid = applications_oid
      AND index_definition.indisunique
      AND index_definition.indnullsnotdistinct = false
      AND index_definition.indkey[0] IN (
        public_reference_attnum,
        idempotency_key_hash_attnum
      )
      AND index_definition.indnatts = 1
      AND index_definition.indpred IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint AS constraint_definition
        WHERE constraint_definition.conindid = index_definition.indexrelid
          AND constraint_definition.contype = 'u'
          AND constraint_definition.conname IN (
            'applications_public_reference_unique',
            'applications_idempotency_key_hash_unique'
          )
      )
  ) THEN
    RAISE EXCEPTION
      'Phase 6 found a duplicate or wrong-named uniqueness definition'
      USING ERRCODE = '42P16';
  END IF;
END
$phase6_existing_constraints$;

DO $phase6_add_constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.applications'::regclass
      AND conname = 'applications_public_reference_unique'
  ) THEN
    ALTER TABLE public.applications
      ADD CONSTRAINT applications_public_reference_unique
      UNIQUE (public_reference);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.applications'::regclass
      AND conname = 'applications_idempotency_key_hash_unique'
  ) THEN
    ALTER TABLE public.applications
      ADD CONSTRAINT applications_idempotency_key_hash_unique
      UNIQUE (idempotency_key_hash);
  END IF;
END
$phase6_add_constraints$;

DO $phase6_final_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_definition
    JOIN pg_catalog.pg_index AS backing_index
      ON backing_index.indexrelid = constraint_definition.conindid
    WHERE constraint_definition.conrelid = 'public.applications'::regclass
      AND constraint_definition.conname = 'applications_public_reference_unique'
      AND constraint_definition.contype = 'u'
      AND NOT constraint_definition.condeferrable
      AND NOT constraint_definition.condeferred
      AND backing_index.indisunique
      AND backing_index.indisvalid
      AND backing_index.indisready
      AND backing_index.indnullsnotdistinct = false
      AND backing_index.indnkeyatts = 1
      AND backing_index.indnatts = 1
      AND backing_index.indoption[0] = 0
      AND backing_index.indkey[0] = (
        SELECT attnum
        FROM pg_catalog.pg_attribute
        WHERE attrelid = 'public.applications'::regclass
          AND attname = 'public_reference'
          AND NOT attisdropped
      )
      AND backing_index.indpred IS NULL
  ) THEN
    RAISE EXCEPTION
      'Phase 6 public_reference UNIQUE constraint validation failed'
      USING ERRCODE = '42P16';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_definition
    JOIN pg_catalog.pg_index AS backing_index
      ON backing_index.indexrelid = constraint_definition.conindid
    WHERE constraint_definition.conrelid = 'public.applications'::regclass
      AND constraint_definition.conname = 'applications_idempotency_key_hash_unique'
      AND constraint_definition.contype = 'u'
      AND NOT constraint_definition.condeferrable
      AND NOT constraint_definition.condeferred
      AND backing_index.indisunique
      AND backing_index.indisvalid
      AND backing_index.indisready
      AND backing_index.indnullsnotdistinct = false
      AND backing_index.indnkeyatts = 1
      AND backing_index.indnatts = 1
      AND backing_index.indoption[0] = 0
      AND backing_index.indkey[0] = (
        SELECT attnum
        FROM pg_catalog.pg_attribute
        WHERE attrelid = 'public.applications'::regclass
          AND attname = 'idempotency_key_hash'
          AND NOT attisdropped
      )
      AND backing_index.indpred IS NULL
  ) THEN
    RAISE EXCEPTION
      'Phase 6 idempotency_key_hash UNIQUE constraint validation failed'
      USING ERRCODE = '42P16';
  END IF;
END
$phase6_final_check$;

COMMIT;