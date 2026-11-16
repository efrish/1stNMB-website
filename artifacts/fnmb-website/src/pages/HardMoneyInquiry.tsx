import React, { useRef, useState, useEffect } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, ShieldAlert, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { useSubmitHardMoneyInquiry } from "@workspace/api-client-react";
import { hardMoneyInquirySchema, type HardMoneyInquiryFormData, type HardMoneyInquiryParsedData } from "./HardMoneyInquiry.schema";
import { processInquirySubmission } from "./HardMoneyInquiry.logic";

import { checkHoneypot, manageFocus } from "./HardMoneyInquiry.dom-helpers";
import { useSearch } from "wouter";
import { getLendingOffer, lendingOffers, readLendingAttribution, withOfferContext } from "@/lib/lending-offers";
import { CONTACT_WORDING, MARKETING_WORDING, HARD_MONEY_WORDING, LENDING_CONSENT_VERSION } from "@/content/lendingConsent";

export default function HardMoneyInquiryPage() {
  const requestedOffer = getLendingOffer(useSearch());
  const offer = requestedOffer === "construction" || requestedOffer === "fix-and-flip" ? requestedOffer : undefined;
  const { toast } = useToast();
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<{ message: string; isConflict?: boolean } | null>(null);

  const successRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Focus management
  useEffect(() => {
    manageFocus(isSubmitted, submitError, successRef.current, errorRef.current);
  }, [isSubmitted, submitError]);

  // Track submission state safely and idempotency
  const isSubmittingRef = useRef(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => {
    try {
      const stored = sessionStorage.getItem("fnmb_hm_idempotency");
      if (stored) return stored;
    } catch { /* Storage may be disabled; retain the key in component state. */ }
    const generated = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `fnmb-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    try { sessionStorage.setItem("fnmb_hm_idempotency", generated); } catch { /* Storage is optional. */ }
    return generated;
  });

  const submitInquiry = useSubmitHardMoneyInquiry({
    request: {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    },
  });

  const form = useForm<HardMoneyInquiryFormData, unknown, HardMoneyInquiryParsedData>({
    resolver: zodResolver(hardMoneyInquirySchema),
    defaultValues: {
      firstName: "", lastName: "", email: "", phone: "",
      propertyAddress: "", propertyType: "",
      estimatedValue: "" as unknown as number,
      amountRequested: "" as unknown as number,
      existingMortgagesLiens: "" as unknown as number,
      purpose: undefined as unknown as "Purchase" | "Refinance",
      businessUse: "", closingTimeline: "",
      occupancy: "non-owner-occupied",
      nonOwnerOccupiedConfirmation: false,
      additionalCollateral: "",
      additionalCollateralOccupancy: undefined,
      notes: "", website: "",
      contactConsent: false,
      marketingConsent: false,
    }
  });

  // Retain entered details in React state on errors, never in browser storage.

  const onSubmit = async (values: HardMoneyInquiryParsedData) => {
    if (isSubmittingRef.current) return;
    setSubmitError(null);
    const notes = withOfferContext(values.notes || "", offer);
    if (notes.length > 3000) {
      form.setError("notes", { message: "Please shorten your notes to leave room for the loan-review topic (maximum 2,900 characters)." });
      return;
    }

    isSubmittingRef.current = true;
    try {
      if (checkHoneypot(formRef.current, values.website)) {
        setSubmitError({ message: "An error occurred while submitting your inquiry. Please try again or contact us directly." });
        return;
      }

      const result = await processInquirySubmission(
        { ...values, notes, loanOffer: offer ?? "hard-money", consentVersion: LENDING_CONSENT_VERSION, marketingConsent: values.marketingConsent === true },
        false, // The synchronous ref above already owns the submission lock.
        submitInquiry.mutateAsync,
        readLendingAttribution
      );

      if (!result) return;

      if (result.type === "success") {
        setReference(result.reference);
        setIsSubmitted(true);
        window.scrollTo(0, 0);
      } else if (result.type === "honeypot") {
        setSubmitError({ message: "An error occurred while submitting your inquiry. Please try again or contact us directly." });
      } else if (result.type === "conflict") {
        setSubmitError({ message: result.message, isConflict: true });
      } else {
        setSubmitError({ message: result.message, isConflict: false });
      }
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleStartNew = () => {
    const generated = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `fnmb-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    try { sessionStorage.setItem("fnmb_hm_idempotency", generated); } catch { /* Storage is optional. */ }
    setIdempotencyKey(generated);
    setSubmitError(null);
  };

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4 py-24">
        <motion.div 
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="bg-white p-10 rounded-2xl shadow-xl border border-border max-w-lg text-center"
          role="status"
          aria-live="polite"
        >
          <div className="w-20 h-20 bg-accent/20 text-accent rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="h-10 w-10" aria-hidden="true" />
          </div>
          <h1 tabIndex={-1} ref={successRef} className="font-serif text-3xl font-bold text-primary mb-4 focus:outline-none">Inquiry Received</h1>
          <p className="text-muted-foreground mb-8 text-lg">
            Thank you for your hard-money inquiry. 1stNMB received the details you provided for case-by-case review, and a team member may follow up to discuss your scenario. The team aims to respond the same day or within 24–48 hours where practical, but no response time is guaranteed.
          </p>
          {reference && (
            <div className="mb-8 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              <span className="block mb-1">Your inquiry reference:</span>
              <strong className="text-foreground text-lg select-all" aria-label={`Reference number ${reference}`}>{reference}</strong>
            </div>
          )}
          <Link href="/">
            <Button size="lg" className="w-full bg-primary hover:bg-primary/90 text-white">Return to Home</Button>
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center py-20 px-4">
      <div className="w-full max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-10">
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-4">{offer ? "Request a Loan Review" : "Hard Money & Bridge Loan Inquiry"}</h1>
          {offer && <p className="font-semibold text-primary mb-4">{lendingOffers[offer]}</p>}
          <a href="tel:+18183711665" className="inline-block mb-4 font-semibold text-primary underline underline-offset-4">
            Call (818) 371-1665
          </a>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            Provide the basic details of your business-purpose investment-property scenario below. 1stNMB is a California mortgage and real-estate financing broker—not a bank or direct lender. California availability and any lending-partner option are subject to property, lender, state licensing, and underwriting requirements.
          </p>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <div className="bg-white p-5 sm:p-8 md:p-10 rounded-2xl shadow-sm border border-border">

            {submitError && (
              <div
                ref={errorRef}
                className="mb-8 p-4 rounded-lg bg-destructive/10 border border-destructive/20 flex flex-col gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
                role="alert"
                tabIndex={-1}
              >
                <div className="flex items-start gap-3 text-destructive">
                  <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                  <p className="font-medium">{submitError.message}</p>
                </div>
                {submitError.isConflict && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleStartNew}
                    className="self-start mt-2 border-destructive/30 hover:bg-destructive/10"
                  >
                    <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
                    Start New Request
                  </Button>
                )}
              </div>
            )}

            <Form {...form}>
              <form ref={formRef} onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
                
                <div className="space-y-6">
                  <div className="border-b border-border pb-4 mb-6">
                    <h2 className="text-xl font-serif font-bold text-primary">Applicant Information</h2>
                  </div>
                  
                  <div className="grid md:grid-cols-2 gap-6">
                    <FormField control={form.control} name="firstName" render={({ field }) => (
                      <FormItem>
                        <FormLabel>First Name <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="lastName" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Last Name <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  
                  <div className="grid md:grid-cols-2 gap-6">
                    <FormField control={form.control} name="email" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email Address <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input type="email" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="phone" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone Number <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input type="tel" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="space-y-6 pt-6">
                  <div className="border-b border-border pb-4 mb-6">
                    <h2 className="text-xl font-serif font-bold text-primary">Loan Scenario</h2>
                  </div>

                  <FormField control={form.control} name="propertyAddress" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Subject Property Address <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                      <FormControl><Input placeholder="Street, city, state, ZIP" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <div className="grid md:grid-cols-2 gap-6">
                    <FormField control={form.control} name="propertyType" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Property Type <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input placeholder="e.g. Single Family, Multi-family, Commercial" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="businessUse" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Business Use <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input placeholder="e.g. Fix and flip, rental, commercial investment" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <div className="grid md:grid-cols-3 gap-6">
                    <FormField control={form.control} name="estimatedValue" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Estimated Property Value ($) <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input type="number" min="0" step="1000" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="amountRequested" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Requested Amount ($) <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input type="number" min="0" step="1000" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="existingMortgagesLiens" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Existing Mortgages & Liens ($) <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input type="number" min="0" step="1000" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" placeholder="Enter 0 if none" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <FormField control={form.control} name="purpose" render={({ field }) => (
                      <FormItem className="space-y-3">
                        <div id="hm-purpose-label" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Loan Purpose <span className="text-destructive" aria-hidden="true">*</span></div>
                        <FormControl>
                          <RadioGroup onValueChange={field.onChange} value={field.value || ""} className="flex flex-col space-y-1" aria-required="true" aria-labelledby="hm-purpose-label">
                            <FormItem className="flex items-center space-x-3 space-y-0">
                              <FormControl><RadioGroupItem value="Purchase" /></FormControl>
                              <FormLabel className="font-normal cursor-pointer">Property Purchase</FormLabel>
                            </FormItem>
                            <FormItem className="flex items-center space-x-3 space-y-0">
                              <FormControl><RadioGroupItem value="Refinance" /></FormControl>
                              <FormLabel className="font-normal cursor-pointer">Refinance Existing</FormLabel>
                            </FormItem>
                          </RadioGroup>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="closingTimeline" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Closing Timeline <span className="text-destructive" aria-hidden="true">*</span></FormLabel>
                        <FormControl><Input placeholder="e.g. Closing in 30 days, ASAP" className="bg-gray-50/50" {...field} value={field.value ?? ""} aria-required="true" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <div className="bg-muted/40 p-4 rounded-lg border border-border/50 space-y-4">
                    <FormField control={form.control} name="nonOwnerOccupiedConfirmation" render={({ field }) => (
                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                        <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} aria-required="true" /></FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel className="text-sm font-medium text-foreground cursor-pointer">
                            {HARD_MONEY_WORDING} <span className="text-destructive" aria-hidden="true">*</span>
                          </FormLabel>
                          <FormMessage />
                        </div>
                      </FormItem>
                    )} />
                  </div>

                  <div className="space-y-4 rounded-lg border border-border/50 p-4">
                    <h3 className="font-medium text-primary">Additional Collateral (Optional)</h3>
                    <FormField control={form.control} name="additionalCollateral" render={({ field }) => (
                      <FormItem>
                        <FormLabel>Additional Collateral Details</FormLabel>
                        <FormControl><Input placeholder="Describe any additional property or collateral" className="bg-gray-50/50" {...field} value={field.value ?? ""} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="additionalCollateralOccupancy" render={({ field }) => (
                      <FormItem className="space-y-3">
                        <div id="hm-collateral-label" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Additional Collateral Occupancy</div>
                        <FormControl>
                          <RadioGroup onValueChange={field.onChange} value={field.value || ""} className="flex flex-col space-y-1" aria-labelledby="hm-collateral-label">
                            <FormItem className="flex items-center space-x-3 space-y-0">
                              <FormControl><RadioGroupItem value="owner-occupied" /></FormControl>
                              <FormLabel className="font-normal cursor-pointer">Owner occupied</FormLabel>
                            </FormItem>
                            <FormItem className="flex items-center space-x-3 space-y-0">
                              <FormControl><RadioGroupItem value="non-owner-occupied" /></FormControl>
                              <FormLabel className="font-normal cursor-pointer">Non-owner occupied</FormLabel>
                            </FormItem>
                          </RadioGroup>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>

                  <FormField control={form.control} name="notes" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Scenario Details & Notes (Optional)</FormLabel>
                      <p className="text-[0.8rem] text-muted-foreground mb-2">
                        If applicable, include existing mortgage/lien balances, lien priorities, or payoff info.
                      </p>
                      <FormControl><Textarea placeholder="Please provide any additional context about the property, your experience, or specific challenges." className="min-h-[120px] bg-gray-50/50" {...field} value={field.value ?? ""} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <div className="absolute opacity-0 -z-10 pointer-events-none" aria-hidden="true">
                  <FormField control={form.control} name="website" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Website (Do not fill this out)</FormLabel>
                      <FormControl><Input tabIndex={-1} autoComplete="off" {...field} value={field.value ?? ""} /></FormControl>
                    </FormItem>
                  )} />
                </div>

                <div className="bg-muted/50 p-4 rounded-lg border border-border/50">
                  <FormField control={form.control} name="contactConsent" render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox checked={field.value} onCheckedChange={field.onChange} aria-required="true" />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel className="text-sm font-medium text-foreground cursor-pointer">
                          {CONTACT_WORDING} 1stNMB is Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers. <span className="text-destructive" aria-hidden="true">*</span>
                        </FormLabel>
                        <FormMessage />
                      </div>
                    </FormItem>
                  )} />
                </div>

                <FormField control={form.control} name="marketingConsent" render={({ field }) => (
                  <FormItem className="flex items-start gap-3">
                    <FormControl><Checkbox checked={field.value ?? false} onCheckedChange={field.onChange} /></FormControl>
                    <FormLabel className="text-sm leading-relaxed">{MARKETING_WORDING}</FormLabel>
                    <FormMessage />
                  </FormItem>
                )} />
                <div className="pt-4 flex flex-col-reverse sm:flex-row items-center justify-between gap-4">
                  <div className="text-sm text-muted-foreground flex items-center">
                    <ShieldAlert className="w-4 h-4 mr-2 opacity-70" aria-hidden="true" /> Inquiry details provided for review
                  </div>
                  <Button 
                    type="submit" 
                    size="lg" 
                    className="bg-accent text-primary hover:bg-accent/90 min-w-[200px] w-full sm:w-auto"
                    disabled={submitInquiry.isPending}
                    aria-disabled={submitInquiry.isPending}
                  >
                    {submitInquiry.isPending ? "Submitting..." : (
                      <>Submit Inquiry <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></>
                    )}
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Subject to underwriting, eligibility, lender approval, rates, terms, and availability, which vary. No guaranteed approval, funding, or timing; this is not an offer or commitment.
                </p>
              </form>
            </Form>
          </div>
        </motion.div>
      </div>
    </div>
  );
}