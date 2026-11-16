-- Development-only contact inquiry reference migration.
--
-- This is an additive reference for the new contact_inquiries table. It is
-- deliberately not a startup migration and does not alter applications or
-- any existing CRM/email data. Apply it only through the authorized
-- development schema workflow.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public, pg_catalog;

CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id serial PRIMARY KEY,
  reference text NOT NULL,
  idempotency_key_hash text NOT NULL,
  payload_hash text NOT NULL,
  name text NOT NULL,
  email text NOT NULL,
  phone text,
  topic text NOT NULL,
  message text NOT NULL,
  preferred_contact_method text NOT NULL,
  consent boolean NOT NULL,
  consent_details jsonb NOT NULL,
  consent_recorded_at timestamp NOT NULL DEFAULT now(),
  attribution jsonb,
  created_at timestamp NOT NULL DEFAULT now(),

  crm_status text NOT NULL DEFAULT 'pending',
  crm_attempts integer NOT NULL DEFAULT 0,
  crm_last_attempt_at timestamp,
  crm_error text,

  notification_email_status text NOT NULL DEFAULT 'pending',
  notification_email_attempts integer NOT NULL DEFAULT 0,
  notification_email_last_attempt_at timestamp,
  notification_email_error text,

  borrower_email_status text NOT NULL DEFAULT 'pending',
  borrower_email_attempts integer NOT NULL DEFAULT 0,
  borrower_email_last_attempt_at timestamp,
  borrower_email_error text,

  CONSTRAINT contact_inquiries_reference_unique UNIQUE (reference),
  CONSTRAINT contact_inquiries_idempotency_key_hash_unique UNIQUE (idempotency_key_hash)
);

CREATE INDEX IF NOT EXISTS contact_inquiries_created_at_idx
  ON public.contact_inquiries (created_at);
CREATE INDEX IF NOT EXISTS contact_inquiries_crm_status_idx
  ON public.contact_inquiries (crm_status);
CREATE INDEX IF NOT EXISTS contact_inquiries_notification_email_status_idx
  ON public.contact_inquiries (notification_email_status);
CREATE INDEX IF NOT EXISTS contact_inquiries_borrower_email_status_idx
  ON public.contact_inquiries (borrower_email_status);

COMMIT;