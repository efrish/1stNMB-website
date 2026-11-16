import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Development-only public contact inquiry storage.
 *
 * Contact details and consent are intentionally immutable after insertion.
 * Delivery bookkeeping is kept on this table so the CRM, team email, and
 * visitor email channels can be reconciled independently without changing the
 * submitted contact record.
 */
export const contactInquiriesTable = pgTable(
  "contact_inquiries",
  {
    id: serial("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    idempotencyKeyHash: text("idempotency_key_hash").notNull().unique(),
    payloadHash: text("payload_hash").notNull(),

    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    topic: text("topic").notNull(),
    message: text("message").notNull(),
    preferredContactMethod: text("preferred_contact_method").notNull(),
    consent: boolean("consent").notNull(),
    consentDetails: jsonb("consent_details").notNull(),
    consentRecordedAt: timestamp("consent_recorded_at").defaultNow().notNull(),
    attribution: jsonb("attribution"),
    createdAt: timestamp("created_at").defaultNow().notNull(),

    crmStatus: text("crm_status").notNull().default("pending"),
    crmAttempts: integer("crm_attempts").notNull().default(0),
    crmLastAttemptAt: timestamp("crm_last_attempt_at"),
    crmError: text("crm_error"),

    notificationEmailStatus: text("notification_email_status").notNull().default("pending"),
    notificationEmailAttempts: integer("notification_email_attempts").notNull().default(0),
    notificationEmailLastAttemptAt: timestamp("notification_email_last_attempt_at"),
    notificationEmailError: text("notification_email_error"),

    borrowerEmailStatus: text("borrower_email_status").notNull().default("pending"),
    borrowerEmailAttempts: integer("borrower_email_attempts").notNull().default(0),
    borrowerEmailLastAttemptAt: timestamp("borrower_email_last_attempt_at"),
    borrowerEmailError: text("borrower_email_error"),
  },
  (table) => ({
    createdAtIndex: index("contact_inquiries_created_at_idx").on(table.createdAt),
    crmStatusIndex: index("contact_inquiries_crm_status_idx").on(table.crmStatus),
    notificationEmailStatusIndex: index("contact_inquiries_notification_email_status_idx").on(
      table.notificationEmailStatus,
    ),
    borrowerEmailStatusIndex: index("contact_inquiries_borrower_email_status_idx").on(
      table.borrowerEmailStatus,
    ),
  }),
);

export const insertContactInquirySchema = createInsertSchema(contactInquiriesTable).omit({
  id: true,
  createdAt: true,
  consentRecordedAt: true,
});

export type InsertContactInquiry = z.infer<typeof insertContactInquirySchema>;
export type ContactInquiry = typeof contactInquiriesTable.$inferSelect;