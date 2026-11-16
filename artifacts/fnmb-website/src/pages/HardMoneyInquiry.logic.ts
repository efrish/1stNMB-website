import { type HardMoneyInquiryParsedData } from "./HardMoneyInquiry.schema";

export type SubmitResult = 
  | { type: "success"; reference: string }
  | { type: "honeypot" }
  | { type: "conflict"; message: string }
  | { type: "error"; message: string };

export async function processInquirySubmission(
  values: HardMoneyInquiryParsedData,
  isSubmitting: boolean,
  mutateAsync: (params: { data: any }) => Promise<{ reference?: string }>,
  getAttribution: () => any
): Promise<SubmitResult | null> {
  if (isSubmitting) {
    return null;
  }

  // Honeypot check is now handled upstream via DOM inspection + React state, 
  // but we keep a fallback safety check here.
  if (values.website) {
    return { type: "honeypot" };
  }

  try {
    const attribution = getAttribution();

    const response = await mutateAsync({
      data: {
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        propertyAddress: values.propertyAddress,
        propertyType: values.propertyType,
        estimatedValue: Number(values.estimatedValue),
        amountRequested: Number(values.amountRequested),
        existingMortgagesLiens: Number(values.existingMortgagesLiens),
        purpose: values.purpose,
        businessUse: values.businessUse,
        closingTimeline: values.closingTimeline,
        occupancy: values.occupancy,
        nonOwnerOccupiedConfirmation: values.nonOwnerOccupiedConfirmation,
        additionalCollateral: values.additionalCollateral || undefined,
        additionalCollateralOccupancy: values.additionalCollateralOccupancy,
        notes: values.notes || undefined,
        contactConsent: values.contactConsent,
        ...(values.loanOffer ? { loanOffer: values.loanOffer } : {}),
        ...(values.consentVersion ? { consentVersion: values.consentVersion, marketingConsent: values.marketingConsent === true } : {}),
        attribution: attribution
      }
    });

    if (response && response.reference) {
      return { type: "success", reference: response.reference };
    } else {
      return { type: "error", message: "Invalid response missing reference." };
    }
  } catch (error: any) {
    const status = error?.status || error?.response?.status;
    if (status === 428) return { type: "error", message: "Please refresh the page and review the consent and occupancy acknowledgments before submitting. Marketing is optional; leaving it unchecked is valid. Your entered details have not been cleared. Copy any details you want to keep before reloading." };
    if (status === 400) return { type: "error", message: "Please check the form for invalid fields and try again." };
    if (status === 409) return { type: "conflict", message: "This request conflicts with a recently submitted inquiry that had different details. If you intended to change details, please start a new application." };
    if (status === 429) return { type: "error", message: "Too many attempts. Please wait a moment before trying again." };
    
    return { type: "error", message: "A network or unexpected error occurred. Please verify your connection and try again." };
  }
}
