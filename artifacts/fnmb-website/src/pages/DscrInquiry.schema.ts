import * as z from "zod";

const money = (label: string) =>
  z.coerce.number({ invalid_type_error: `${label} must be a number` }).max(1000000000, `${label} exceeds the limit`);

export const dscrInquirySchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100, "Maximum 100 characters"),
  lastName: z.string().trim().min(1, "Last name is required").max(100, "Maximum 100 characters"),
  email: z.string().trim().email("Enter a valid email address").max(254, "Maximum 254 characters"),
  phone: z.string().trim().max(30, "Maximum 30 characters").refine((val) => {
    const digits = val.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15 && val.length >= 10;
  }, { message: "Enter a phone number with 10 to 15 digits" }),
  purpose: z.enum(["Purchase", "Refinance"], { required_error: "Choose purchase or refinance" }),
  amountRequested: money("Requested amount").positive("Requested amount must be greater than zero"),
  propertyAddress: z.string().trim().min(1, "Property address is required").max(300, "Maximum 300 characters"),
  propertyType: z.string().trim().min(1, "Property type is required").max(120, "Maximum 120 characters"),
  estimatedValue: money("Estimated value").positive("Estimated value must be greater than zero"),
  existingMortgagesLiens: z.union([z.number(), z.string().trim().min(1, "Enter the lien balance, or 0 if none.")]).pipe(money("Existing liens").min(0, "Cannot be negative. Enter 0 if none.")),
  monthlyRentalIncome: z.union([z.number(), z.string().trim().min(1, "Enter monthly rent, or 0 if vacant.")]).pipe(money("Monthly rent").min(0, "Cannot be negative. Enter 0 if vacant.")),
  unitCount: z.coerce.number({ invalid_type_error: "Unit count must be a number" })
    .int("Enter a whole number of units")
    .min(1, "At least 1 unit")
    .max(10000, "Unit count exceeds the limit"),
  rentalIncomeBasis: z.enum(["current-lease", "estimated-market-rent"], { required_error: "Tell us how the rent figure was determined" }),
  closingTimeline: z.string().trim().max(120, "Maximum 120 characters").optional(),
  notes: z.string().trim().max(3000, "Maximum 3000 characters").optional(),
  nonOwnerOccupiedConfirmation: z.boolean().refine(v => v === true, { message: "Please confirm this is a non-owner-occupied business rental." }),
  contactConsent: z.boolean().refine(v => v === true, { message: "Contact consent is required so we can respond to this inquiry." }),
  marketingConsent: z.boolean(),
  website: z.string().max(200).optional(),
});

export type DscrInquiryFormData = z.input<typeof dscrInquirySchema>;
export type DscrInquiryParsedData = z.output<typeof dscrInquirySchema>;
