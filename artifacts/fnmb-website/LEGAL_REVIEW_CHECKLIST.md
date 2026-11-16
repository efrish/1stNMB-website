# Legal Review Checklist for 1stNMB Web Applications

This document provides a checklist for the owner and their legal counsel to review the newly implemented Privacy Policy, Terms of Use, and Accessibility Statement before they are published (i.e., before removing the draft notice).

## 1. General Disclaimers and Notices
- [ ] Ensure that the "Draft Notice" has been evaluated. Once all pages are approved by counsel, remove the draft banners from the following files:
  - `src/pages/PrivacyPolicy.tsx`
  - `src/pages/TermsOfUse.tsx`
  - `src/pages/Accessibility.tsx`
- [ ] Confirm that entity information is exact and matches legal registrations: "Pacific Inter Capital Investment Solutions, Inc. dba First Nationwide Mortgage Bankers (1stNMB)".
- [ ] Verify that existing DRE and NMLS license numbers correspond to the correct entity and broker definitions in `Footer.tsx` and wherever else referenced.
- [ ] Confirm that the referenced email (`info@1stnmb.com`), phone number (`(818) 371-1665`), and physical address are operational and correctly reflect your desired public contact information.

## 2. Privacy Policy Review (`/privacy-policy`)
- [ ] **Data Collection Methods**: Validate that the stated methods accurately reflect current application workflows (contact forms capturing names, emails, topics, preferences/consents; loan forms specifically capturing financial/property data).
- [ ] **Technical and Session Data**: Verify the accuracy of the statement regarding standard technical logs and `sessionStorage` for attribution, and the instruction for users to avoid placing sensitive personal data in URL query strings.
- [ ] **Third-Party Disclosures**: Ensure that references to external CRM, email, SMS, and third-party assets (like Google Fonts or maps) adequately capture all existing service vendors and integrations.
- [ ] **Data Sharing & Retention**: 
  - Review the described recipient purposes to ensure they neutrally and accurately reflect how you process, share, or potentially sell data in the normal course of business.
  - Confirm the policy correctly limits the collection of financial details to specific loan application forms.
  - Verify that the statement regarding data retention correctly highlights factors (legal, business relationship, operational necessity) determining how long records are kept.
- [ ] **California Privacy Rights (CCPA/CPRA)**: 
  - Ensure the explanation around applicable rights (know/access, correct, delete, opt-out, non-discrimination) matches your legal obligations under California law.
  - Confirm that verification requirements, legal exceptions to deletion (such as mortgage compliance laws), and response timeline commitments align with your current internal procedures and legal constraints.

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
1. Remove the `<div className="bg-amber-50 ...">Draft Notice...</div>` elements from the three legal page `.tsx` files.
2. Keep a finalized copy of the policy versions and this checklist in your compliance records.