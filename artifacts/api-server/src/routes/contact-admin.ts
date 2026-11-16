import { Router, type IRouter } from "express";
import { desc, lt } from "drizzle-orm";
import { contactInquiriesTable, db } from "@workspace/db";
import { requireAdminAuth } from "./admin";

const router: IRouter = Router();

function projection() {
  return {
    reference: contactInquiriesTable.reference,
    topic: contactInquiriesTable.topic,
    createdAt: contactInquiriesTable.createdAt,
    borrowerEmailStatus: contactInquiriesTable.borrowerEmailStatus,
    borrowerEmailAttempts: contactInquiriesTable.borrowerEmailAttempts,
    notificationEmailStatus: contactInquiriesTable.notificationEmailStatus,
    notificationEmailAttempts: contactInquiriesTable.notificationEmailAttempts,
    crmStatus: contactInquiriesTable.crmStatus,
    crmAttempts: contactInquiriesTable.crmAttempts,
    crmError: contactInquiriesTable.crmError,
  };
}

function encodeCursor(createdAt: Date): string {
  return Buffer.from(createdAt.toISOString(), "utf8").toString("base64url");
}

function decodeCursor(value: unknown): Date | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) return null;
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const date = new Date(decoded);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

router.get("/admin/contact-inquiries", requireAdminAuth, async (req, res) => {
  const rawLimit = req.query.limit;
  const limit = rawLimit === undefined ? 50 : Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    res.status(400).json({ error: "Invalid limit" });
    return;
  }

  const rawCursor = req.query.cursor;
  const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor);
  if (rawCursor !== undefined && !cursor) {
    res.status(400).json({ error: "Invalid cursor" });
    return;
  }

  try {
    const where = cursor
      ? lt(contactInquiriesTable.createdAt, cursor)
      : undefined;
    const query = db.select(projection()).from(contactInquiriesTable);
    const rows = await (where ? query.where(where) : query)
      .orderBy(desc(contactInquiriesTable.createdAt))
      .limit(limit + 1);

    const page = rows.slice(0, limit).map((row) => ({
      reference: row.reference,
      topic: row.topic,
      createdAt: row.createdAt.toISOString(),
      borrowerEmailStatus: row.borrowerEmailStatus,
      borrowerEmailAttempts: row.borrowerEmailAttempts,
      notificationEmailStatus: row.notificationEmailStatus,
      notificationEmailAttempts: row.notificationEmailAttempts,
      crmStatus: row.crmStatus,
      crmAttempts: row.crmAttempts,
      crmError: row.crmError,
    }));
    const last = page.at(-1);

    res.json({
      items: page,
      ...(rows.length > limit && last
        ? { nextCursor: encodeCursor(new Date(last.createdAt)) }
        : {}),
    });
  } catch {
    req.log.error(
      { errorCategory: "database_unavailable" },
      "Failed to fetch contact inquiry projection",
    );
    res.status(500).json({ error: "Failed to fetch contact inquiries" });
  }
});

export default router;