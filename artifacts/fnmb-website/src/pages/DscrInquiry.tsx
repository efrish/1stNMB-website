import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "wouter";
import { AlertCircle, ArrowRight, CheckCircle2, Home, Phone, RefreshCw, ShieldCheck } from "lucide-react";
import { useSubmitDscrInquiry } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { readLendingAttribution } from "@/lib/lending-offers";
import { CONTACT_WORDING, MARKETING_WORDING, RENTAL_WORDING } from "@/content/lendingConsent";
import { dscrInquirySchema, type DscrInquiryFormData, type DscrInquiryParsedData } from "./DscrInquiry.schema";
import { loadOrCreateIdempotencyKey, rotateIdempotencyKey, submitDscr } from "./DscrInquiry.logic";

function safeSession(): Storage | null {
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
}

const req = <span className="text-destructive" aria-hidden="true">*</span>;
const inputCls = "bg-gray-50/50 h-11";

const emptyValues: DscrInquiryFormData = {
  firstName: "", lastName: "", email: "", phone: "",
  purpose: undefined as unknown as "Purchase",
  amountRequested: "" as unknown as number,
  propertyAddress: "", propertyType: "",
  estimatedValue: "" as unknown as number,
  existingMortgagesLiens: "" as unknown as number,
  monthlyRentalIncome: "" as unknown as number,
  unitCount: 1,
  rentalIncomeBasis: undefined as unknown as "current-lease",
  closingTimeline: "", notes: "",
  nonOwnerOccupiedConfirmation: false,
  contactConsent: false,
  marketingConsent: false,
  website: "",
};

function Section({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-5">
      <legend className="flex items-center gap-3 mb-5">
        <span className="w-8 h-8 rounded-full bg-primary text-white text-sm font-bold flex items-center justify-center" aria-hidden="true">{step}</span>
        <span className="text-xl font-serif font-bold text-primary">{title}</span>
      </legend>
      {children}
    </fieldset>
  );
}

export default function DscrInquiryPage() {
  const [idempotencyKey, setIdempotencyKey] = useState(() => loadOrCreateIdempotencyKey(safeSession()));
  const [receipt, setReceipt] = useState<{ reference: string; replayed: boolean } | null>(null);
  const [submitError, setSubmitError] = useState<{ message: string; isConflict: boolean } | null>(null);
  const [locked, setLocked] = useState(false);
  const lockRef = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);

  const submitInquiry = useSubmitDscrInquiry({ request: { headers: { "Idempotency-Key": idempotencyKey } } });

  const form = useForm<DscrInquiryFormData, unknown, DscrInquiryParsedData>({
    // This resolver version types input/output alike; Zod parses the monetary
    // string inputs into numbers before the submit handler receives them.
    resolver: zodResolver(dscrInquirySchema) as Resolver<DscrInquiryFormData, unknown, DscrInquiryParsedData>,
    defaultValues: emptyValues,
  });

  useEffect(() => {
    if (receipt) successRef.current?.focus();
    else if (submitError) errorRef.current?.focus();
  }, [receipt, submitError]);

  const onSubmit = async (values: DscrInquiryParsedData) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setLocked(true);
    setSubmitError(null);
    try {
      const result = await submitDscr(values, submitInquiry.mutateAsync, readLendingAttribution);
      if (result.type === "success") {
        setReceipt({ reference: result.reference, replayed: result.replayed });
        window.scrollTo(0, 0);
      } else {
        setSubmitError({ message: result.message, isConflict: result.type === "conflict" });
      }
    } finally {
      lockRef.current = false;
      setLocked(false);
    }
  };

  // Explicit visitor action only: new key, cleared form and receipt.
  const startNewInquiry = () => {
    setIdempotencyKey(rotateIdempotencyKey(safeSession()));
    form.reset(emptyValues);
    setReceipt(null);
    setSubmitError(null);
    window.scrollTo(0, 0);
  };

  // After a 409, rotate the key but keep entries so the visitor can review and resend manually.
  const startNewAfterConflict = () => {
    setIdempotencyKey(rotateIdempotencyKey(safeSession()));
    setSubmitError(null);
  };

  if (receipt) {
    return (
      <div className="min-h-[100dvh] bg-gray-50 flex items-center justify-center px-4 py-20">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          className="bg-white p-8 sm:p-10 rounded-2xl shadow-xl border border-border max-w-lg w-full text-center" role="status" aria-live="polite">
          <div className="w-16 h-16 bg-accent/20 text-accent rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 ref={successRef} tabIndex={-1} className="font-serif text-3xl font-bold text-primary mb-4 focus:outline-none">Inquiry saved</h1>
          <p className="text-muted-foreground mb-6 text-base sm:text-lg leading-relaxed">
            Thank you. Your DSCR rental inquiry was saved for review by 1stNMB. A team member may reach out using the contact details you provided. Response times vary and are not guaranteed.
          </p>
          <div className="mb-6 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            <span className="block mb-1">Keep this reference for your records</span>
            <strong className="text-foreground text-lg select-all" aria-label={`Reference ${receipt.reference}`}>{receipt.reference}</strong>
            {receipt.replayed && <span className="block mt-2">This matches a submission already sent from this browser; it was not sent twice.</span>}
          </div>
          <p className="text-sm text-muted-foreground mb-8">
            Questions in the meantime? Call <a href="tel:+18183711665" className="text-primary font-semibold underline-offset-2 hover:underline">(818) 371-1665</a>.
          </p>
          <div className="flex flex-col gap-3">
            <Link href="/" className="inline-flex items-center justify-center h-11 rounded-md bg-primary text-white font-medium hover:bg-primary/90">Return to Home</Link>
            <Button variant="outline" size="lg" onClick={startNewInquiry}>Start a new inquiry</Button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-gray-50">
      <section className="bg-primary text-white py-14 md:py-20">
        <div className="container mx-auto px-4 max-w-3xl">
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-accent text-sm font-semibold tracking-widest uppercase mb-3">DSCR rental financing</motion.p>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="font-serif text-3xl md:text-5xl font-bold mb-4">Tell us about your rental property</motion.h1>
          <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="text-primary-foreground/85 text-base md:text-lg leading-relaxed">
            A short inquiry for non-owner-occupied rental purchases and refinances. It takes about three minutes, and no documents or Social Security number are needed. 1stNMB is a California mortgage broker, not a direct lender; any option is subject to lender and underwriting review.
          </motion.p>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-primary-foreground/80">
            <span className="inline-flex items-center gap-2"><Home className="h-4 w-4 text-accent" aria-hidden="true" /> Investment properties only</span>
            <a href="tel:+18183711665" className="inline-flex items-center gap-2 hover:text-white"><Phone className="h-4 w-4 text-accent" aria-hidden="true" /> Prefer to talk? (818) 371-1665</a>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-3xl -mt-6 pb-20">
        <div className="bg-white p-5 sm:p-8 md:p-10 rounded-2xl shadow-sm border border-border">
          {submitError && (
            <div ref={errorRef} tabIndex={-1} role="alert"
              className="mb-8 p-4 rounded-lg bg-destructive/10 border border-destructive/20 flex flex-col gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50">
              <div className="flex items-start gap-3 text-destructive">
                <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" aria-hidden="true" />
                <p className="font-medium">{submitError.message}</p>
              </div>
              {submitError.isConflict && (
                <Button type="button" variant="outline" size="sm" onClick={startNewAfterConflict} className="self-start border-destructive/30 hover:bg-destructive/10">
                  <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" /> Start a new inquiry
                </Button>
              )}
            </div>
          )}

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-10">
              <Section step="1" title="About you">
                <div className="grid md:grid-cols-2 gap-5">
                  <FormField control={form.control} name="firstName" render={({ field }) => (
                    <FormItem><FormLabel>First name {req}</FormLabel><FormControl><Input autoComplete="given-name" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="lastName" render={({ field }) => (
                    <FormItem><FormLabel>Last name {req}</FormLabel><FormControl><Input autoComplete="family-name" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="email" render={({ field }) => (
                    <FormItem><FormLabel>Email {req}</FormLabel><FormControl><Input type="email" inputMode="email" autoComplete="email" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="phone" render={({ field }) => (
                    <FormItem><FormLabel>Phone {req}</FormLabel><FormControl><Input type="tel" inputMode="tel" autoComplete="tel" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
              </Section>

              <Section step="2" title="The loan">
                <FormField control={form.control} name="purpose" render={({ field }) => (
                  <FormItem className="space-y-3">
                    <div id="dscr-purpose-label" className="text-sm font-medium">Purchase or refinance? {req}</div>
                    <FormControl>
                      <RadioGroup onValueChange={field.onChange} value={field.value || ""} className="grid grid-cols-2 gap-3" aria-required="true" aria-labelledby="dscr-purpose-label">
                        {(["Purchase", "Refinance"] as const).map(v => (
                          <FormItem key={v} className="flex items-center gap-3 space-y-0 rounded-lg border border-border px-4 py-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                            <FormControl><RadioGroupItem value={v} /></FormControl>
                            <FormLabel className="font-normal cursor-pointer flex-1">{v}</FormLabel>
                          </FormItem>
                        ))}
                      </RadioGroup>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <div className="grid md:grid-cols-2 gap-5">
                  <FormField control={form.control} name="amountRequested" render={({ field }) => (
                    <FormItem><FormLabel>Loan amount requested ($) {req}</FormLabel><FormControl><Input type="number" inputMode="decimal" min="0" step="any" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="closingTimeline" render={({ field }) => (
                    <FormItem><FormLabel>Closing timeline (optional)</FormLabel><FormControl><Input placeholder="e.g. within 45 days" className={inputCls} {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
              </Section>

              <Section step="3" title="The property">
                <FormField control={form.control} name="propertyAddress" render={({ field }) => (
                  <FormItem><FormLabel>Property address {req}</FormLabel><FormControl><Input autoComplete="street-address" placeholder="Street, city, state, ZIP" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                )} />
                <div className="grid md:grid-cols-2 gap-5">
                  <FormField control={form.control} name="propertyType" render={({ field }) => (
                    <FormItem><FormLabel>Property type {req}</FormLabel><FormControl><Input placeholder="e.g. single-family, duplex, 5-unit" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="unitCount" render={({ field }) => (
                    <FormItem><FormLabel>Number of units {req}</FormLabel><FormControl><Input type="number" inputMode="numeric" min="1" step="1" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="estimatedValue" render={({ field }) => (
                    <FormItem><FormLabel>Estimated value ($) {req}</FormLabel><FormControl><Input type="number" inputMode="decimal" min="0" step="any" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="existingMortgagesLiens" render={({ field }) => (
                    <FormItem><FormLabel>Existing mortgages and liens ($) {req}</FormLabel><FormControl><Input type="number" inputMode="decimal" min="0" step="any" placeholder="Enter 0 if none" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
              </Section>

              <Section step="4" title="Rental income">
                <FormField control={form.control} name="monthlyRentalIncome" render={({ field }) => (
                  <FormItem className="md:max-w-sm"><FormLabel>Total monthly rent, all units ($) {req}</FormLabel><FormControl><Input type="number" inputMode="decimal" min="0" step="any" placeholder="Enter 0 if vacant" className={inputCls} {...field} value={field.value ?? ""} aria-required="true" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="rentalIncomeBasis" render={({ field }) => (
                  <FormItem className="space-y-3">
                    <div id="dscr-basis-label" className="text-sm font-medium">This rent figure is based on {req}</div>
                    <FormControl>
                      <RadioGroup onValueChange={field.onChange} value={field.value || ""} className="grid sm:grid-cols-2 gap-3" aria-required="true" aria-labelledby="dscr-basis-label">
                        {([["current-lease", "A current lease"], ["estimated-market-rent", "Estimated market rent"]] as const).map(([v, label]) => (
                          <FormItem key={v} className="flex items-center gap-3 space-y-0 rounded-lg border border-border px-4 py-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                            <FormControl><RadioGroupItem value={v} /></FormControl>
                            <FormLabel className="font-normal cursor-pointer flex-1">{label}</FormLabel>
                          </FormItem>
                        ))}
                      </RadioGroup>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="notes" render={({ field }) => (
                  <FormItem><FormLabel>Anything else we should know? (optional)</FormLabel><FormControl><Textarea placeholder="Short-term vs. long-term rental, entity vesting, questions for the team. Please do not include account or Social Security numbers." className="min-h-[110px] bg-gray-50/50" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                )} />
              </Section>

              <div className="absolute opacity-0 -z-10 pointer-events-none h-0 overflow-hidden" aria-hidden="true">
                <FormField control={form.control} name="website" render={({ field }) => (
                  <FormItem><FormLabel>Website (leave blank)</FormLabel><FormControl><Input tabIndex={-1} autoComplete="off" {...field} value={field.value ?? ""} /></FormControl></FormItem>
                )} />
              </div>

              <div className="space-y-3 rounded-xl bg-muted/40 border border-border/60 p-4 sm:p-5">
                <FormField control={form.control} name="nonOwnerOccupiedConfirmation" render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 space-y-0">
                    <FormControl><Checkbox checked={field.value} onCheckedChange={v => field.onChange(v === true)} aria-required="true" className="mt-0.5" /></FormControl>
                    <div className="space-y-1"><FormLabel className="text-sm font-medium leading-snug cursor-pointer">{RENTAL_WORDING} {req}</FormLabel><FormMessage /></div>
                  </FormItem>
                )} />
                <FormField control={form.control} name="contactConsent" render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 space-y-0">
                    <FormControl><Checkbox checked={field.value} onCheckedChange={v => field.onChange(v === true)} aria-required="true" className="mt-0.5" /></FormControl>
                    <div className="space-y-1"><FormLabel className="text-sm font-medium leading-snug cursor-pointer">{CONTACT_WORDING} {req}</FormLabel><FormMessage /></div>
                  </FormItem>
                )} />
                <FormField control={form.control} name="marketingConsent" render={({ field }) => (
                  <FormItem className="flex flex-row items-start gap-3 space-y-0 pt-3 border-t border-border/60">
                    <FormControl><Checkbox checked={field.value} onCheckedChange={v => field.onChange(v === true)} className="mt-0.5" /></FormControl>
                    <FormLabel className="text-sm font-normal leading-snug text-muted-foreground cursor-pointer">{MARKETING_WORDING}</FormLabel>
                  </FormItem>
                )} />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-sm text-muted-foreground flex items-center"><ShieldCheck className="w-4 h-4 mr-2 text-accent" aria-hidden="true" /> Saved securely for loan review</p>
                <Button type="submit" size="lg" disabled={locked} aria-disabled={locked} className="bg-accent text-primary hover:bg-accent/90 w-full sm:w-auto sm:min-w-[220px] h-12 font-semibold">
                  {locked ? "Submitting..." : <>Submit DSCR inquiry <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></>}
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Subject to underwriting, eligibility, lender approval, rates, terms, and availability, which vary. No guaranteed approval, funding, or timing; this is not an offer or commitment to lend.
              </p>
            </form>
          </Form>
        </div>
      </div>
    </div>
  );
}
