-- Add CRM sync tracking columns to the existing applications table.
-- This migration is safe to run against a database that already has the
-- applications table from the initial project setup.

ALTER TABLE "applications"
  ADD COLUMN IF NOT EXISTS "crm_status" text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS "crm_attempts" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "crm_last_attempt_at" timestamp,
  ADD COLUMN IF NOT EXISTS "crm_error" text;
