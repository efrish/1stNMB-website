import { Router, type IRouter } from "express";
import { db, applicationsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import {
  CrmDeliveryError,
  claimCrmDelivery,
  finishCrmDelivery,
  sendToCrm,
} from "./applications";

const router: IRouter = Router();

const MANUAL_RESENDABLE_STATUSES = new Set([
  "pending",
  "failed",
  "permanent_failed",
  // Legacy rows explicitly skipped by the pre-cutoff reconciliation can be
  // reviewed and manually sent after that reconciliation is complete.
  "skipped",
]);

async function finishAdminCrmOutcome(
  req: any,
  applicationId: number,
  attempt: number,
  status: "sent" | "failed" | "ambiguous" | "permanent_failed",
  error: string | null,
): Promise<boolean> {
  try {
    await finishCrmDelivery(applicationId, attempt, { status, error });
    return true;
  } catch (finishErr) {
    // A finish failure leaves the receiver outcome unknown. Never report
    // "sent", and do not classify this as a permanent CRM rejection.
    req.log.error(
      { applicationId, status, err: "bookkeeping_unknown" },
      "CRM delivery status bookkeeping failed",
    );
    if (status !== "ambiguous") {
      try {
        await finishCrmDelivery(applicationId, attempt, {
          status: "ambiguous",
          error: "bookkeeping_unknown",
        });
      } catch (quarantineErr) {
        req.log.error(
          { applicationId, err: "quarantine_bookkeeping_failed" },
          "CRM delivery could not be quarantined",
        );
        void quarantineErr;
      }
    }
    void finishErr;
    return false;
  }
}

export function requireAdminAuth(req: any, res: any, next: any) {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    res.status(503).json({ error: "Admin not configured" });
    return;
  }
  const auth = req.headers["authorization"] ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token !== adminPassword) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}

router.get("/admin/applications", requireAdminAuth, async (req, res) => {
  try {
    const applications = await db
      .select()
      .from(applicationsTable)
      .orderBy(desc(applicationsTable.submittedAt));
    res.json(applications);
  } catch (err) {
    req.log.error(err, "Failed to fetch applications");
    res.status(500).json({ error: "Failed to fetch applications" });
  }
});

router.post("/admin/applications/:id/resend-crm", requireAdminAuth, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid application ID" });
    return;
  }

  let app: typeof applicationsTable.$inferSelect | undefined;
  try {
    const [found] = await db
      .select()
      .from(applicationsTable)
      .where(eq(applicationsTable.id, id));
    app = found;
  } catch (err) {
    req.log.error(err, "Failed to fetch application for CRM resend");
    res.status(500).json({ error: "Failed to fetch application" });
    return;
  }

  if (!app) {
    res.status(404).json({ error: "Application not found" });
    return;
  }

  if (!MANUAL_RESENDABLE_STATUSES.has(app.crmStatus)) {
    res.status(409).json({
      success: false,
      error:
        app.crmStatus === "sent" || app.crmStatus === "ambiguous"
          ? "CRM delivery cannot be manually resent from this status"
          : "CRM delivery is already in progress",
    });
    return;
  }

  const attempts = app.crmAttempts ?? 0;
  const claim = await claimCrmDelivery(id, {
    expectedAttempts: attempts,
    expectedStatus: app.crmStatus as "pending" | "failed" | "permanent_failed" | "skipped",
    manual: true,
  }).catch((err) => {
    req.log.error({ applicationId: id, err: "claim_failed" }, "Failed to claim CRM resend");
    void err;
    return null;
  });
  if (!claim) {
    res.status(409).json({ success: false, error: "CRM delivery is already in progress" });
    return;
  }

  let sendError: unknown;
  let sendFailed = false;
  try {
    await sendToCrm({
      applicationId: app.id,
      type: app.type,
      firstName: app.firstName,
      lastName: app.lastName,
      email: app.email,
      phone: app.phone,
      data: (app.data ?? {}) as Record<string, unknown>,
      publicReference: claim.publicReference,
      submittedAt: app.submittedAt,
    });
  } catch (err) {
    sendFailed = true;
    sendError = err;
  }

  if (sendFailed) {
    const errCode =
      sendError && typeof sendError === "object" && "code" in sendError && typeof sendError.code === "string"
        ? sendError.code
        : "delivery_unknown";
    const ambiguous =
      sendError instanceof CrmDeliveryError
        ? sendError.outcome === "ambiguous"
        : true;
    const retryable =
      sendError instanceof CrmDeliveryError && sendError.retryable;
    const status = ambiguous ? "ambiguous" : retryable ? "failed" : "permanent_failed";
    const finalized = await finishAdminCrmOutcome(req, id, claim.attempt, status, errCode);
    req.log.warn(
      { applicationId: id, crm: finalized && !ambiguous ? status : "ambiguous" },
      "Manual CRM resend did not complete",
    );
    res.status(502).json({
      success: false,
      error: ambiguous || !finalized
        ? "CRM delivery outcome is unknown"
        : "CRM delivery did not complete",
    });
    return;
  }

  const finalized = await finishAdminCrmOutcome(req, id, claim.attempt, "sent", null);
  if (!finalized) {
    req.log.warn(
      { applicationId: id, crm: "ambiguous" },
      "Manual CRM resend outcome is unknown",
    );
    res.status(502).json({ success: false, error: "CRM delivery outcome is unknown" });
    return;
  }

  req.log.info({ applicationId: id }, "Manual CRM resend succeeded");
  res.json({ success: true, crmStatus: "sent" });
});

export default router;
