# Legal Review Checklist for 1stNMB Web Applications

This document provides a checklist for the owner and their legal counsel to review the Privacy Policy, Terms of Use, and Accessibility Statement.

The Privacy Policy on `/privacy-policy/` has been replaced with the finalized policy dated December 27, 2026, and its draft notice has been removed. Terms of Use and Accessibility remain drafts until separately approved.

## 1. General Disclaimers and Notices
- [ ] Ensure that the remaining "Draft Notice" banners have been evaluated. Once Terms of Use and Accessibility are approved by counsel, remove the draft banners from:
  - `src/pages/TermsOfUse.tsx`
  - `src/pages/Accessibility.tsx`
- [ ] Confirm that entity information is exact and matches legal registrations: "Pacific Inter Capital Investment Solutions, Inc. dba First Nationwide Mortgage Bankers (1stNMB)".
- [ ] Verify that existing DRE and NMLS license numbers correspond to the correct entity and broker definitions in `Footer.tsx` and wherever else referenced.
- [ ] Confirm that the referenced email (`info@1stnmb.com`), phone number (`(818) 371-1665`), and physical address are operational and correctly reflect your desired public contact information.

## 2. Privacy Policy Review (`/privacy-policy`)
- [ ] Confirm the published page matches the finalized Privacy Policy dated December 27, 2026, including Meta Lead Ads, Calendly scheduling, SMS/email opt-out, GLBA summary, Meta Pixel, CCPA/CPRA rights, and licensing disclosures.
- [ ] Confirm the draft notice is absent from the Privacy Policy page.
- [ ] Confirm entity, office, phone, email, website, CA DRE, and NMLS details match the approved disclosures.

## 3. Terms of Use Review (`/terms-of-use`)
- [ ] **Nature of Content**: Validate that the text explicitly states the content is informational only, not a commitment to underwrite or guarantee approval (case-by-case evaluation). 
- [ ] **Rates and Offers**: Ensure the language successfully conveys that rates, terms, and eligibility vary, and that website information is not a rate lock or offer.
- [ ] **Loan Types and Programs**:
  - Verify the language accurately describes "business-purpose, non-owner occupied" programs for hard money/bridge loans.
  - Confirm that consumer loans or primary residence hard money loans are correctly excluded.
- [ ] **Geographic and Licensing Constraints**: Review the statements surrounding California availability versus out-of-state eligibility through lending partners.
- [ ] **Governing Law and Dispute Resolution**: 
  - Ensure the selection of California governing law is accurate.
  - Confirm that the absence of forced arbitration and class action waivers (unless introduced in a separate lending agreement) aligns with your legal strategy and consumer protection mandates.
  - Check that standard disclaimers are balanced with mandatory consumer protections that cannot be waived.

## 4. Accessibility Statement Review (`/accessibility`)
- [ ] **Stated Commitment**: Check the language acknowledging an ongoing commitment to improvement and compliance with WCAG.
- [ ] **Feedback and Alternatives**: Verify that the provided contact methods (phone/email) are correct and capable of accommodating users who need assistance.

## Next Steps After Approval
Once this checklist has been reviewed and cleared by the legal team:
1. The Privacy Policy draft notice has already been removed. After Terms of Use and Accessibility are approved, remove the remaining `<div className="bg-amber-50 ...">Draft Notice...</div>` elements from those two `.tsx` files.
2. Keep a finalized copy of the policy versions and this checklist in your compliance records.