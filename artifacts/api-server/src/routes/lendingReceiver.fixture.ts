/**
 * Isolated receiver emulator of the owner's reported working contract.
 * Independently validates and persists an allowlist; never calls a real service.
 * This is not a copy of the CRM implementation and cannot prove its live storage.
 */
import { createHmac } from "node:crypto";
import { z } from "zod";

const evidence = {
  wording: z.string().min(1),
  version: z.string().min(1),
  acknowledgedAt: z.string().datetime(),
};
const acknowledgment = z.object({ acknowledged: z.boolean(), ...evidence }).strict();
const receiverSchema = z.object({
  submissionId: z.string().min(1),
  formReference: z.string().min(1),
  submittedAt: z.string().datetime(),
  borrower: z.object({
    firstName: z.string().min(1), lastName: z.string().min(1),
    email: z.string().email(), phone: z.string().min(1),
  }).strict(),
  requestedLoanAmount: z.number().positive(),
  purpose: z.enum(["purchase", "refinance"]),
  source: z.literal("fnmb-website"),
  offerClassification: z.enum(["dscr", "construction", "fix_and_flip", "hard_money"]).optional(),
  contactPrivacyConsent: acknowledgment.optional(),
  nonOwnerOccupiedAcknowledgment: acknowledgment.optional(),
  marketingConsent: z.object({ optedIn: z.boolean(), ...evidence }).strict().optional(),
  property: z.object({
    addressLine1: z.string().optional(), addressLine2: z.string().optional(),
    city: z.string().optional(), state: z.string().optional(),
    postalCode: z.string().optional(), propertyType: z.string().optional(),
    estimatedValue: z.number().positive().optional(),
    rentalDetails: z.object({
      monthlyRentalIncome: z.number().nonnegative(),
      unitCount: z.number().int().positive(),
    }).strict().optional(),
  }).strict().optional(),
  campaign: z.object({
    name: z.string().optional(), source: z.string().optional(),
    medium: z.string().optional(), term: z.string().optional(), content: z.string().optional(),
  }).strict().optional(),
  tracking: z.record(z.string().max(200)),
}).strict();

export function isolatedLendingReceiver(secret: string) {
  const stored = new Map<string, z.infer<typeof receiverSchema>>();
  const nonces = new Set<string>();
  function receive(_url: unknown, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    const timestamp = headers.get("X-1stNMB-Timestamp") ?? "";
    const nonce = headers.get("X-1stNMB-Nonce") ?? "";
    const raw = String(init?.body ?? "");
    const expected = createHmac("sha256", secret).update(`${timestamp}.${nonce}.${raw}`).digest("hex");
    if (!nonce || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
        headers.get("X-1stNMB-Signature") !== expected) return { status: 401 };
    if (nonces.has(nonce)) return { status: 409 };
    nonces.add(nonce);
    let parsed;
    try { parsed = receiverSchema.safeParse(JSON.parse(raw)); } catch { return { status: 400 }; }
    if (!parsed.success) return { status: 400 };
    // Synchronous check + insert models atomic uniqueness of submissionId.
    if (stored.has(parsed.data.submissionId)) return { status: 200 };
    stored.set(parsed.data.submissionId, parsed.data);
    return { status: 201 };
  }
  return { stored, receive };
}
