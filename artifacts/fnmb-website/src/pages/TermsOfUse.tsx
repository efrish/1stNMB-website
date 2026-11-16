import React from "react";

export default function TermsOfUse() {
  return (
    <div className="container mx-auto px-4 py-16 md:py-24 max-w-4xl">
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md px-4 py-3 mb-10 text-sm text-amber-800 dark:text-amber-300">
        <strong>Draft Notice:</strong> Draft for owner/legal review — not yet approved for publication. It does not constitute legal advice.
      </div>

      <h1 className="text-4xl md:text-5xl font-serif font-bold text-primary mb-6">Terms of Use</h1>
      
      <div className="prose prose-slate max-w-none text-muted-foreground">
        <p><strong>Last Updated:</strong> {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
        
        <p>
          Welcome to the website of Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers ("1stNMB", "we", "us", or "our"). 
          By accessing or using our website and services, you agree to be bound by these Terms of Use.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">1. Informational Purposes Only; No Commitment to Lend</h2>
        <p>
          The content on this website is provided for general informational purposes only. Nothing on this site constitutes a guarantee of approval, an offer to lend, or a commitment to underwrite any loan. 
          Rates, terms, and eligibility vary; information on this site is not a rate lock, offer, or commitment, as all terms depend on individual application review.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">2. Hard Money and Bridge Financing</h2>
        <p>
          Our hard money and bridge loan programs are explicitly for <strong>business-purpose, non-owner occupied properties</strong> only. 
          Consumer loans or primary residence hard money loans are not offered through these specific commercial programs.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">3. Licensing and Geographic Availability</h2>
        <p>
          1stNMB is a licensed mortgage and real-estate financing broker in California (California DRE Corporation License 01875449 · NMLS Company ID 327221). 
          Investment property financing outside of California is potentially available only through eligible lending partners and remains subject to property, lender, state, licensing, and underwriting requirements. 
          Availability is determined strictly on a case-by-case basis.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">4. Intellectual Property</h2>
        <p>
          All content, design, text, graphics, and interfaces on this website are the intellectual property of 1stNMB or its licensors. 
          Third-party trademarks and logos are the property of their respective owners. You may not reproduce, distribute, or create derivative works from our content without explicit written permission.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">5. Disclaimers and Limitation of Liability</h2>
        <p>
          The website and its contents are provided on an "as is" and "as available" basis without any warranties of any kind, either express or implied. 
          1stNMB disclaims all liability for any errors or omissions in the content, or for any actions taken in reliance on such information. 
          These disclaimers are subject to any mandatory consumer protections provided by applicable law that cannot be contractually waived.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">6. Governing Law and Jurisdiction</h2>
        <p>
          These Terms of Use are governed by and construed in accordance with the laws of the State of California, without regard to its conflict of law principles. 
          Any disputes arising under or in connection with these Terms shall be subject to the exclusive jurisdiction of the state and federal courts located in California. 
          Nothing in these terms constitutes a forced arbitration clause or class action waiver unless explicitly detailed in a separate signed lending agreement.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">7. Contact Information</h2>
        <div className="bg-muted p-4 rounded-md mt-4">
          <p className="mb-1"><strong>First Nationwide Mortgage Bankers (1stNMB)</strong></p>
          <p className="mb-1">21900 Burbank Blvd., #205</p>
          <p className="mb-1">Woodland Hills, CA 91367</p>
          <p className="mb-1"><strong>Email:</strong> <a href="mailto:info@1stnmb.com" className="text-primary hover:underline">info@1stnmb.com</a></p>
          <p><strong>Phone:</strong> (818) 371-1665</p>
        </div>
      </div>
    </div>
  );
}