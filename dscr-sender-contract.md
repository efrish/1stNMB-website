# Lending sender contract

The owner reported the working CRM contract on 2026-10-11. The sender uses
that structure instead of the incompatible proposed `lending` wrapper.
The receiver emulator tests this reported contract independently of the sender.
No real CRM request, email, or lead was sent to establish compatibility.
This is local compatibility evidence, not a claim of live receiver persistence.

## Endpoint and authentication (unchanged)

POST `CRM_BASE_URL` + `/api/integrations/1stnmb/leads`.
HMAC-SHA256 with the existing intake secret over `timestamp.nonce.rawJson`.
Headers: `X-1stNMB-Timestamp`, `X-1stNMB-Nonce`, `X-1stNMB-Signature`.
Each attempt has a fresh nonce and signature, but the saved submission ID,
reference, receipt time, and evidence remain stable. Redirects are not followed.
Accepted duplicates return 200; fresh submissions return 201; authentication
nonce reuse returns 409. Uncertain outcomes remain quarantined, not blindly retried.

## Actual emitted payload

```typescript
{
  submissionId: string, // fnmb- + immutable saved public reference
  formReference: string,
  submittedAt: string, // original server receipt ISO timestamp
  borrower: { firstName: string, lastName: string, email: string, phone: string },
  requestedLoanAmount: number,
  purpose: "purchase" | "refinance",
  source: "fnmb-website",
  offerClassification?: "dscr" | "construction" | "fix_and_flip" | "hard_money",
  contactPrivacyConsent?: {
    acknowledged: boolean, wording: string, version: string, acknowledgedAt: string
  },
  nonOwnerOccupiedAcknowledgment?: {
    acknowledged: boolean, wording: string, version: string, acknowledgedAt: string
  },
  marketingConsent?: {
    optedIn: boolean, wording: string, version: string, acknowledgedAt: string
  },
  property?: {
    addressLine1?: string, addressLine2?: string, city?: string, state?: string,
    postalCode?: string, propertyType?: string, estimatedValue?: number,
    rentalDetails?: { monthlyRentalIncome: number, unitCount: number }
  },
  campaign?: {
    name?: string, source?: string, medium?: string, term?: string, content?: string
  },
  tracking: {
    formType: string, schemaVersion: string,
    landingPath?: string, referrer?: string
  }
}
```

The original formType/schemaVersion strings remain unchanged; offer classification
is a separate field. There is no `lending` object. DSCR maps to `dscr`,
construction to `construction`, fix-and-flip to `fix_and_flip`, and hard-money
to `hard_money`.

Attribution uses existing string tracking fields, not nested tracking objects.
Landing path and sanitized referrer are conservatively capped at 200 characters
each for transmission. This cap is a sender policy, not a claimed exact receiver
maximum: the owner's report did not specify numeric limits. Complete sanitized
attribution stays local. Campaign fields keep their established mapping.

Evidence is copied from saved, validated form facts. Wording/version are assigned
only when the matching form version was submitted, never retroactively to old
clients. Unknown historical evidence is omitted, not invented. The acknowledgment
time is the server-recorded form acknowledgment time, not a fabricated client click
time. Optional marketing starts unchecked; false is transmitted separately from
required consent. Full local evidence includes rent basis, notes, liens, collateral,
and qualification facts even where the receiver's allowlist has no matching field.

## Verification and release

New submissions for all four offers require the recognized form consent version,
both actual required acknowledgments, explicit non-owner occupancy, and an explicit
marketing boolean. False is valid. Missing/unrecognized evidence returns HTTP 428
with refresh-and-review guidance before persistence or delivery; the UI does not
clear fields or rotate the key. Exact historical-key replays still return the
existing receipt without delivering again. Request-schema optional fields remain
for historical replay compatibility; fresh-inquiry rules are enforced after lookup.

Outbound sending also rejects saved lending inquiries with incomplete evidence
using `incomplete_consent_evidence`. This does not modify, enrich, release or resend
historical records. Complete held records retain their established behavior.

The isolated receiver validates exact fields, rejects old wrappers/offer spellings
and non-string tracking, retains consent/rental/campaign fields, verifies HMAC,
rejects signature tampering/nonce replay, and deduplicates re-signed submissions.
Website replay/conflict tests also prevent repeat emails and records.
The fixed receiver-contract block has been removed after these checks.

No held historical lead is automatically replayed. Existing permanently failed
records require deliberate reconciliation before release. A live smoke test
requires separate authorization; no real delivery is claimed from mock results.
Publishing still requires the owner's approval.
