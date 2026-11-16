import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = await readFile(
  new URL("../../lib/db/drizzle/0002_contact_inquiries.sql", import.meta.url),
  "utf8",
);

test("isolated contact migration persists immutable receipt and enforces both unique keys", async () => {
  const database = new PGlite();
  try {
    await database.exec(migration);
    await database.query(`
      INSERT INTO contact_inquiries (
        reference, idempotency_key_hash, payload_hash, name, email, phone,
        topic, message, preferred_contact_method, consent, consent_details,
        consent_recorded_at, crm_status, crm_attempts, notification_email_status,
        notification_email_attempts, borrower_email_status, borrower_email_attempts
      ) VALUES (
        'FNMB-C-TEST-1', 'key-hash-1', 'payload-hash-1', 'Test Contact',
        'test@example.com', NULL, 'general', 'Hello', 'email', true,
        '{"version":"contact-inquiry.v1","consent":true}',
        '2026-01-01T00:00:00Z', 'pending', 0, 'pending', 0, 'pending', 0
      )
    `);

    const projection = await database.query<{
      reference: string;
      topic: string;
      name: string;
      email: string;
      payload_hash: string;
    }>(
      `SELECT reference, topic, name, email, payload_hash
       FROM contact_inquiries
       WHERE reference = 'FNMB-C-TEST-1'`,
    );
    assert.deepEqual(projection.rows, [
      {
        reference: "FNMB-C-TEST-1",
        topic: "general",
        name: "Test Contact",
        email: "test@example.com",
        payload_hash: "payload-hash-1",
      },
    ]);

    await assert.rejects(
      database.query(`
        INSERT INTO contact_inquiries (
          reference, idempotency_key_hash, payload_hash, name, email, topic,
          message, preferred_contact_method, consent, consent_details
        ) VALUES (
          'FNMB-C-TEST-2', 'key-hash-1', 'payload-hash-2', 'Other Contact',
          'other@example.com', 'privacy', 'Other', 'email', true, '{}'
        )
      `),
    );
    await assert.rejects(
      database.query(`
        INSERT INTO contact_inquiries (
          reference, idempotency_key_hash, payload_hash, name, email, topic,
          message, preferred_contact_method, consent, consent_details
        ) VALUES (
          'FNMB-C-TEST-1', 'key-hash-2', 'payload-hash-2', 'Other Contact',
          'other@example.com', 'privacy', 'Other', 'email', true, '{}'
        )
      `),
    );

    const count = await database.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM contact_inquiries",
    );
    assert.equal(count.rows[0]?.count, "1");
  } finally {
    await database.close();
  }
});