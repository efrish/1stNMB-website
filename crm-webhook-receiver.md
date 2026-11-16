# CRM Webhook Receiver — Add This to Your CRM Project

> Historical loan webhook reference. New lending delivery now uses the signed
> contract documented in [lending-crm-intake.md](lending-crm-intake.md) and separate
> opt-in configuration. The contact-only configuration described below remains
> separate; do not enable lending using this old shared-secret-header contract.

Your FNMB website sends applications and (after the receiver contact branch is
approved and published) contact inquiries to your CRM at:

`POST https://century-hollywood-crm.replit.app/api/webhooks/fnmb-application`

To receive these leads, add the code below to your CRM project (century-hollywood-crm).

## Step 1: Set the shared secret in BOTH projects (Secrets tab only — never in code)

Pick one random secret value (e.g. a long random string from a password generator), then:

- In **this project's** Secrets tab: add key `CRM_WEBHOOK_SECRET` with that value
- In the **CRM project's** Secrets tab: add key `FNMB_WEBHOOK_SECRET` with the exact same value

The two values must match exactly. Do not commit the secret to any file.

## Step 2: Add the receiving endpoint (Express)

Paste this route into your CRM's Express server (adjust the lead-saving part to match your CRM's database):

```js
// FNMB website application/contact webhook
app.post("/api/webhooks/fnmb-application", express.json(), async (req, res) => {
  // Verify the shared secret
  const secret = process.env.FNMB_WEBHOOK_SECRET;
  if (!secret || req.get("X-Webhook-Secret") !== secret) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const {
    source,        // "fnmb-website"
    applicationId, // FNMB application ID number for loans; null for contacts
    contactId,     // "contact-" + opaque contact reference for contacts
   publicReference, // opaque borrower-safe reference, stable across retries
   idempotencyKey,  // "fnmb-" + publicReference
    type,          // "long-term", "short-term", or "contact"
    firstName,
    lastName,
    email,
    phone,
    data,          // object with all the application form fields
    submittedAt,   // ISO timestamp
  } = req.body;

  // Contact inquiries use the same additive envelope but are not loans:
  // firstName is the first token of the submitted full name, lastName is the
  // remaining tokens when present, and phone/lastName are intentionally
  // optional. Do not manufacture either value.
  if (type === "contact") {
    if (!firstName || !email || !publicReference || !idempotencyKey) {
      return res.status(400).json({ error: "Missing required contact fields" });
    }
  } else if (!firstName || !lastName || !phone) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  try {
    // IMPORTANT — deduplicate on applicationId. The website retries failed
    // deliveries, so the same lead can legitimately arrive more than once.
    // Every delivery of the same lead carries the same applicationId (and an
    // "X-Idempotency-Key: fnmb-application-<id>" header). If a lead with this
    // applicationId already exists, just return 200 without inserting again:
    //
    // const existing = await db.select().from(leads)
    //   .where(eq(leads.fnmbApplicationId, applicationId));
    // if (existing.length > 0) return res.status(200).json({ ok: true, duplicate: true });

    // TODO: Replace this with however your CRM saves a lead/contact.
    // Keep this branch separate from loan validation and storage. For
    // `type === "contact"`, use contactId/publicReference as the unique
    // contact namespace and do not interpret applicationId as a loan ID.
    // Example if you use a `leads` table:
    //
    // await db.insert(leads).values({
    //   name: `${firstName} ${lastName}`,
    //   email,
    //   phone,
    //   source: "FNMB Website",
    //   status: "hot",
    //   notes: `${type === "long-term" ? "Long-Term Mortgage" : "Bridge Loan"} application #${applicationId}\n` +
    //          JSON.stringify(data, null, 2),
    //   createdAt: new Date(submittedAt),
    // });

   // IMPORTANT: enforce idempotency in the CRM before inserting a lead.
   // Store idempotencyKey (or publicReference) under a unique constraint and
   // return 200 for a previously accepted key. The website sends both the
   // Idempotency-Key and X-Idempotency-Key headers for compatibility.
   console.log("New FNMB lead received:", publicReference);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Failed to save FNMB lead:", err);
    return res.status(500).json({ error: "Failed to save lead" });
  }
});
```

## Payload example

```json
{
  "source": "fnmb-website",
  "applicationId": 42,
  "publicReference": "FNMB-9E7D2AB8A1B2C3D4E5F6",
  "idempotencyKey": "fnmb-FNMB-9E7D2AB8A1B2C3D4E5F6",
  "type": "long-term",
  "firstName": "Jane",
  "lastName": "Doe",
  "email": "jane@example.com",
  "phone": "+18185551234",
  "data": { "loanAmount": "450000", "propertyType": "Single Family" },
  "submittedAt": "2026-07-19T18:30:00.000Z"
}
```

Contact payloads keep the existing source/envelope conventions while using an
explicit contact namespace and a null loan identifier:

```json
{
  "source": "fnmb-website",
  "applicationId": null,
  "contactId": "contact-FNMB-C-7A1B2C3D4E5F",
  "publicReference": "FNMB-C-7A1B2C3D4E5F",
  "idempotencyKey": "fnmb-contact-FNMB-C-7A1B2C3D4E5F",
  "type": "contact",
  "firstName": "Jane",
  "lastName": "Q Public",
  "name": "Jane Q Public",
  "email": "jane@example.com",
  "phone": null,
  "data": { "Contact Intent": "privacy" },
  "submittedAt": "2026-07-19T18:30:00.000Z"
}
```

The receiver must publish this additive `type === "contact"` branch before
contact CRM delivery is considered configured. It must accept optional
`lastName` and `phone` for contacts while retaining the existing
`firstName`/`lastName`/`phone` validation unchanged for `long-term` and
`short-term` loans. Once the explicitly approved `CRM_CONTACT_WEBHOOK_URL`
is set, mononyms and missing phones are mapped truthfully (the optional keys
are omitted); no fake values are used. With only the legacy
`CRM_WEBHOOK_URL`, contact delivery remains `not_configured` and makes no
request. This reference document is not an external receiver deployment and
does not claim that contact integration is verified.

## Notes

- Receiver deduplication must use a durable unique constraint on the stable
  opaque reference and a conflict-safe insert/upsert in the same transaction
  as lead persistence. A separate SELECT followed by INSERT is not atomic.
  Apply this to the active contract in `lending-crm-intake.md`, not by restoring
  the historical loan webhook. Verify a redelivery returns the existing record
  rather than creating another before claiming duplicate protection.

- The website waits up to 10 seconds for the CRM to respond; return `200` quickly.
- If the CRM is down or the endpoint isn't added yet, applications are still saved and the email/SMS alerts still go out — the CRM push failure is only logged.
- The endpoint path can be changed: update `CRM_WEBHOOK_URL` in this project's env vars if you use a different path.
- Contact delivery is separately opt-in: after this contact receiver branch is
  approved and published, set `CRM_CONTACT_WEBHOOK_URL` (usually to the same
  endpoint). `CRM_WEBHOOK_URL` alone never enables contact sends, preventing
  an old loan-only receiver from misclassifying a contact as a loan.
- The sender and receiver have **no verified exactly-once contract**. Sender-side
  claims prevent overlapping sends from this API, but they cannot prove what
  happened after a network timeout, disconnect, HTTP 5xx, or lost completion
  update. Those outcomes are quarantined and are not blindly auto-retried
  because the receiver may have inserted the lead before the response failed.
  Only an explicit HTTP 429 rejection is treated as safely retryable by default.
- This project only knows the webhook contract documented above; it does not
  provide or assume a CRM receiver lookup endpoint. For an ambiguous outcome,
  manually search/reconcile the CRM using the stable opaque
  `publicReference` (and, where the CRM stores it, `idempotencyKey`) before
  considering any resend. If the receiver cannot be checked manually, leave
  the delivery quarantined. Do not create a new CRM record merely because the
  sender timed out, and do not claim that a webhook response proves exactly
  once delivery.
- `applicationId` remains in the envelope for compatibility, but it is a
  sequential internal identifier for loans only. Contact payloads use
  `applicationId: null` plus `contactId`/`publicReference`; never invent a
  loan ID for a contact. Neither internal ID should be shown to borrowers.
