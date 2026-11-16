import * as z from "zod";

export const hardMoneyInquirySchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100, "Maximum 100 characters"),
  lastName: z.string().trim().min(1, "Last name is required").max(100, "Maximum 100 characters"),
  email: z.string().trim().email("Invalid email address").max(254, "Maximum 254 characters"),
  phone: z.string().trim().refine((val) => {
    const digits = val.replace(/\D/g, "");
    return digits.length >= 10 && digits.length <= 15;
  }, { message: "Phone number must contain between 10 and 15 digits" }).refine(val => val.length <= 30, { message: "Maximum 30 characters" }),
  propertyAddress: z.string().trim().min(1, "Property address is required").max(300, "Maximum 300 characters"),
  propertyType: z.string().trim().min(1, "Property type is required").max(120, "Maximum 120 characters"),
  estimatedValue: z.coerce.number({ invalid_type_error: "Must be a valid number" })
    .positive("Estimated value must be greater than zero")
    .max(1000000000, "Estimated value exceeds limit"),
  amountRequested: z.coerce.number({ invalid_type_error: "Must be a valid number" })
    .positive("Amount must be greater than zero")
    .max(1000000000, "Amount requested exceeds limit"),
  existingMortgagesLiens: z.coerce.number({ invalid_type_error: "Must be a valid number" })
    .min(0, "Existing mortgages and liens cannot be negative. Enter 0 if none.")
    .max(1000000000, "Existing mortgages and liens exceed limit"),
  purpose: z.enum(["Purchase", "Refinance"], { required_error: "Please select a purpose" }),
  businessUse: z.string().trim().min(1, "Business use is required").max(300, "Maximum 300 characters"),
  closingTimeline: z.string().trim().min(1, "Closing timeline is required").max(120, "Maximum 120 characters"),
  occupancy: z.literal("non-owner-occupied"),
  nonOwnerOccupiedConfirmation: z.boolean().refine(val => val === true, {
    message: "Confirm the subject property is non-owner occupied.",
  }),
  additionalCollateral: z.string().trim().max(1000, "Maximum 1000 characters").optional(),
  additionalCollateralOccupancy: z.enum(["owner-occupied", "non-owner-occupied"]).optional(),
  notes: z.string().trim().max(3000, "Maximum 3000 characters").optional(),
  contactConsent: z.boolean().refine(val => val === true, { message: "You must consent to be contacted regarding this inquiry." }),
  marketingConsent: z.boolean().optional(),
  loanOffer: z.enum(["hard-money", "construction", "fix-and-flip"]).optional(),
  consentVersion: z.literal("lending-inquiry.v1").optional(),
  website: z.string().max(200).optional(), // honeypot
}).superRefine((value, context) => {
  const hasCollateral = Boolean(value.additionalCollateral);
  const hasCollateralOccupancy = Boolean(value.additionalCollateralOccupancy);
  if (hasCollateral !== hasCollateralOccupancy) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: [hasCollateral ? "additionalCollateralOccupancy" : "additionalCollateral"],
      message: "Provide both the collateral details and its occupancy.",
    });
  }
});

export type HardMoneyInquiryFormData = z.input<typeof hardMoneyInquirySchema>;
export type HardMoneyInquiryParsedData = z.output<typeof hardMoneyInquirySchema>;
