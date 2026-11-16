import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { ArrowRight, CheckCircle2, Clock, Banknote, Building } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import type { AttributionData } from "@/components/TrackingProvider";
import {
  createSessionApplicationStore,
  claimSubmissionGuard,
  processApplicationSubmission,
  readApplicationAttribution,
  type ApplicationPayload,
} from "./ApplicationSubmission.logic";

export const shortTermSchema = z.object({
  firstName: z.string().min(2, "Required"),
  lastName: z.string().min(2, "Required"),
  email: z.string().email("Invalid email"),
  phone: z.string().min(10, "Required"),
  loanAmount: z.coerce.number().min(50000, "Minimum $50k"),
  purpose: z.enum(["purchase", "refinance"], { required_error: "Required" }),
  propertyType: z.string().min(1, "Required"),
  timeline: z.string().min(1, "Required"),
});

export function buildShortTermPayload(
  values: z.infer<typeof shortTermSchema>,
  attribution?: AttributionData,
): ApplicationPayload {
  return {
    type: "short-term",
    firstName: values.firstName,
    lastName: values.lastName,
    email: values.email,
    phone: values.phone,
    data: {
      "Loan Amount": Number(values.loanAmount),
      "Loan Purpose": values.purpose,
      "Project Type": values.propertyType,
      "Closing Timeline": values.timeline,
      ...(attribution ? { Attribution: attribution } : {}),
    },
  };
}

export default function ShortTermApplication() {
  const { toast } = useToast();
  const store = useRef(createSessionApplicationStore("fnmb.short-term-application.submission.v1"));
  const initialReceipt = useRef<ReturnType<typeof store.current.get>>(null);
  const initialReceiptRead = useRef(false);
  if (!initialReceiptRead.current) {
    try {
      initialReceipt.current = store.current.get();
    } catch {
      // Submission remains fail-closed; processApplicationSubmission will
      // surface the storage guidance if the user attempts to submit.
    }
    initialReceiptRead.current = true;
  }
  const [isSubmitted, setIsSubmitted] = useState(initialReceipt.current?.kind === "receipt");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reference, setReference] = useState(
    initialReceipt.current?.kind === "receipt" ? initialReceipt.current.reference : "",
  );
  const submittingRef = useRef(false);
  const attributionRef = useRef<AttributionData | undefined>(undefined);
  const attributionCapturedRef = useRef(false);

  const form = useForm<z.input<typeof shortTermSchema>, unknown, z.output<typeof shortTermSchema>>({
    resolver: zodResolver(shortTermSchema),
    defaultValues: {
      firstName: "", lastName: "", email: "", phone: "",
      loanAmount: 0, purpose: undefined, propertyType: "fix-flip", timeline: "immediately"
    }
  });

  const onSubmit = async (values: z.infer<typeof shortTermSchema>) => {
    if (!claimSubmissionGuard(submittingRef)) return;
    setIsSubmitting(true);
    try {
      if (!attributionCapturedRef.current) {
        attributionRef.current = readApplicationAttribution();
        attributionCapturedRef.current = true;
      }
      const result = await processApplicationSubmission(buildShortTermPayload(values, attributionRef.current), {
        fetchFn: fetch,
        store: store.current,
        cryptoSubtle: window.crypto.subtle,
        generateKey: () => window.crypto.randomUUID(),
      });
      if (result.type === "success") {
        setReference(result.reference);
        setIsSubmitted(true);
        toast({ title: "Application Received", description: "Your information was received for case-by-case review. 1stNMB may follow up regarding next steps." });
        window.scrollTo(0, 0);
      } else {
        toast({ title: result.type === "conflict" ? "Submission Safety Check" : "Submission Error", description: result.message, variant: "destructive" });
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-primary flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="bg-white p-10 rounded-2xl shadow-2xl max-w-lg text-center"
        >
          <div className="w-20 h-20 bg-accent/20 text-accent rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <h1 className="font-serif text-3xl font-bold text-primary mb-4">Application Received</h1>
          <p className="text-muted-foreground mb-8 text-lg">
            Your business-purpose bridge-financing request was received for case-by-case review. 1stNMB may contact you to discuss the investment-property scenario and potential next steps.
          </p>
           {reference && <p className="text-sm text-muted-foreground mb-6">Reference: {reference}</p>}
          <Link href="/">
            <Button size="lg" className="w-full">Return to Home</Button>
          </Link>
          <Button
            type="button"
            variant="ghost"
            className="w-full mt-2"
            onClick={() => {
              store.current.clear();
              form.reset();
              attributionRef.current = undefined;
              attributionCapturedRef.current = false;
              setReference("");
              setIsSubmitted(false);
            }}
          >
            Start a new application
          </Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col md:flex-row">
      {/* Left side - Info */}
      <div className="md:w-1/3 bg-primary text-white p-10 md:p-16 flex flex-col justify-center border-b-[8px] md:border-b-0 md:border-r-[8px] border-accent">
        <h1 className="font-serif text-4xl font-bold mb-6">Business-Purpose Bridge & Hard Money Financing</h1>
        <p className="text-primary-foreground/80 mb-12 text-lg">
          1stNMB is a California mortgage and real-estate financing broker—not a bank or direct lender. Share your investment-property scenario for case-by-case review; California availability is subject to property, lender, state licensing, and underwriting requirements.
        </p>
        
        <div className="space-y-8">
          <div className="flex gap-4">
            <Clock className="h-8 w-8 text-accent shrink-0" />
            <div>
              <h3 className="font-bold text-lg">Review Approach</h3>
              <p className="text-primary-foreground/70 text-sm">Timing depends on the scenario, documentation, lender criteria, and underwriting.</p>
            </div>
          </div>
          <div className="flex gap-4">
            <Building className="h-8 w-8 text-accent shrink-0" />
            <div>
              <h3 className="font-bold text-lg">Asset-Based Considerations</h3>
              <p className="text-primary-foreground/70 text-sm">Eligible lenders may consider property value, project details, and available documentation alongside applicable requirements.</p>
            </div>
          </div>
          <div className="flex gap-4">
            <Banknote className="h-8 w-8 text-accent shrink-0" />
            <div>
              <h3 className="font-bold text-lg">Structure & Leverage</h3>
              <p className="text-primary-foreground/70 text-sm">Financing structure, leverage, rates, and terms vary by property, lender, and underwriting.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right side - Form */}
      <div className="md:w-2/3 p-6 md:p-16 flex items-center justify-center">
        <div className="w-full max-w-xl">
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
            <h2 className="font-serif text-3xl font-bold text-primary mb-2">Bridge & Hard Money Application</h2>
            <p className="text-muted-foreground mb-8">Tell us about the business-purpose investment-property scenario. This initial inquiry is for discussion and review; lender documentation and credit requirements vary.</p>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                
                <div className="bg-muted/30 p-6 rounded-xl space-y-6 border border-border">
                  <h3 className="font-bold text-primary">Deal Basics</h3>
                  <FormField control={form.control} name="loanAmount" render={({ field }) => (
                    <FormItem><FormLabel>Requested Loan Amount ($)</FormLabel><FormControl><Input type="number" {...field} className="bg-white" /></FormControl><FormMessage /></FormItem>
                  )} />
                   <FormField control={form.control} name="purpose" render={({ field }) => (
                     <FormItem><FormLabel>Loan Purpose</FormLabel>
                       <FormControl>
                         <select className="flex h-10 w-full rounded-md border border-input bg-white px-3 py-2 text-sm" {...field} value={field.value ?? ""} required>
                           <option value="" disabled>Select purpose</option>
                           <option value="purchase">Purchase</option>
                           <option value="refinance">Refinance</option>
                         </select>
                       </FormControl>
                       <FormMessage />
                     </FormItem>
                   )} />
                  
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="propertyType" render={({ field }) => (
                      <FormItem><FormLabel>Project Type</FormLabel>
                        <FormControl>
                          <select className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-white px-3 py-2 text-sm" {...field}>
                            <option value="fix-flip">Fix & Flip</option>
                            <option value="bridge">Bridge / Acquisition</option>
                            <option value="ground-up">Ground-Up Construction</option>
                          </select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="timeline" render={({ field }) => (
                      <FormItem><FormLabel>Closing Timeline</FormLabel>
                        <FormControl>
                          <select className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-white px-3 py-2 text-sm" {...field}>
                            <option value="immediately">ASAP (Under 14 days)</option>
                            <option value="30days">Within 30 Days</option>
                            <option value="browsing">Just exploring options</option>
                          </select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="bg-muted/30 p-6 rounded-xl space-y-6 border border-border">
                  <h3 className="font-bold text-primary">Contact Info</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="firstName" render={({ field }) => (
                      <FormItem><FormLabel>First Name</FormLabel><FormControl><Input className="bg-white" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="lastName" render={({ field }) => (
                      <FormItem><FormLabel>Last Name</FormLabel><FormControl><Input className="bg-white" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control} name="email" render={({ field }) => (
                      <FormItem><FormLabel>Email</FormLabel><FormControl><Input type="email" className="bg-white" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={form.control} name="phone" render={({ field }) => (
                      <FormItem><FormLabel>Cell Phone</FormLabel><FormControl><Input className="bg-white" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                  </div>
                </div>

                <Button type="submit" disabled={isSubmitting} size="lg" className="w-full text-lg h-14 bg-accent text-primary hover:bg-accent/90">
                  {isSubmitting ? "Submitting…" : "Submit for Review"} {!isSubmitting && <ArrowRight className="ml-2 h-5 w-5" />}
                </Button>
                <p className="text-xs leading-relaxed text-muted-foreground text-center">
                  Subject to underwriting, eligibility, lender approval, rates, terms, and availability, which vary. No guaranteed approval, funding, or timing; this is not an offer or commitment.
                </p>
              </form>
            </Form>
          </motion.div>
        </div>
      </div>
    </div>
  );
}