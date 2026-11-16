import { pgTable, serial, text, timestamp, jsonb, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const applicationsTable = pgTable("applications", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  data: jsonb("data").notNull(),
  submittedAt: timestamp("submitted_at").defaultNow().notNull(),
  // Opaque reference safe to show to a borrower. This is deliberately not
  // the sequential database id. Legacy rows may be null until backfilled.
  publicReference: text("public_reference").unique(),
  // Idempotency is scoped to a caller-supplied key and bound to the canonical
  // request payload. Both columns are nullable for legacy applications.
  idempotencyKeyHash: text("idempotency_key_hash").unique(),
  idempotencyPayloadHash: text("idempotency_payload_hash"),
  // CRM sync tracking
  crmStatus: text("crm_status").notNull().default("pending"),  // pending | sending | sent | failed | permanent_failed | ambiguous | skipped
  crmAttempts: integer("crm_attempts").notNull().default(0),
  crmLastAttemptAt: timestamp("crm_last_attempt_at"),
  crmError: text("crm_error"),
  // Email channels are tracked independently. "ambiguous" means the SMTP
  // outcome was not known and must not be blindly retried.
  borrowerEmailStatus: text("borrower_email_status").notNull().default("skipped"),
  borrowerEmailAttempts: integer("borrower_email_attempts").notNull().default(0),
  borrowerEmailLastAttemptAt: timestamp("borrower_email_last_attempt_at"),
  borrowerEmailError: text("borrower_email_error"),
  // Legacy rows have no notification attempt; new submission code overrides
  // this to pending before it starts delivery.
  notificationEmailStatus: text("notification_email_status").notNull().default("skipped"),
  notificationEmailAttempts: integer("notification_email_attempts").notNull().default(0),
  notificationEmailLastAttemptAt: timestamp("notification_email_last_attempt_at"),
  notificationEmailError: text("notification_email_error"),
});

export const insertApplicationSchema = createInsertSchema(applicationsTable).omit({
  id: true,
  submittedAt: true,
});
export type InsertApplication = z.infer<typeof insertApplicationSchema>;
export type Application = typeof applicationsTable.$inferSelect;
