import React from "react";

export default function Accessibility() {
  return (
    <div className="container mx-auto px-4 py-16 md:py-24 max-w-4xl">
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-md px-4 py-3 mb-10 text-sm text-amber-800 dark:text-amber-300">
        <strong>Draft Notice:</strong> Draft for owner/legal review — not yet approved for publication. It does not constitute legal advice.
      </div>

      <h1 className="text-4xl md:text-5xl font-serif font-bold text-primary mb-6">Accessibility Statement</h1>
      
      <div className="prose prose-slate max-w-none text-muted-foreground">
        <p>
          Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers ("1stNMB"), 
          is committed to making our website and services accessible to everyone, including individuals with disabilities.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">Our Commitment</h2>
        <p>
          We are engaged in an ongoing commitment to improve the accessibility of our digital properties. 
          While we strive to ensure that our website is accessible and user-friendly, maintaining compliance with accessibility 
          guidelines, such as the Web Content Accessibility Guidelines (WCAG), is an evolving and continuous process. 
          We are dedicated to actively enhancing the user experience for all visitors.
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">Feedback and Alternatives</h2>
        <p>
          We welcome your feedback on the accessibility of the 1stNMB website. If you encounter any barriers while using our site, 
          or if you need an alternative method to access our information or services, please contact us. 
          Our team will be happy to assist you by providing the information, item, or transaction you seek through an alternative 
          communication method that is accessible for you (for example, through telephone support).
        </p>

        <h2 className="text-2xl font-serif font-semibold text-primary mt-8 mb-4">Contact Information</h2>
        <p>Please reach out to us using the following contact details to discuss any accessibility issues or request assistance:</p>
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