import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { ArrowRight, CheckCircle2, Building, DollarSign, User } from "lucide-react";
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

const personalSchema = z.object({
  firstName: z.string().min(2, "Required"),
  lastName: z.string().min(2, "Required"),
  email: z.string().email("Invalid email"),
  phone: z.string().min(10, "Required"),
  ssn: z.string().min(9, "Required"),
});

export const longTermPropertySchema = z.object({
  address: z.string().min(5, "Required"),
  city: z.string().min(2, "Required"),
  state: z.string().min(2, "Required"),
  zip: z.string().min(5, "Required"),
  purchasePrice: z.coerce.number().min(10000, "Required"),
  downPayment: z.coerce.number().min(0, "Required"),
  loanAmount: z.coerce.number().positive("Enter a requested loan amount"),
  purpose: z.enum(["purchase", "refinance"]),
});

export function buildLongTermPayload(
  personal: z.infer<typeof personalSchema>,
  property: z.infer<typeof longTermPropertySchema>,
  financial: z.infer<typeof financialSchema>,
  attribution?: AttributionData,
): ApplicationPayload {
  return {
    type: "long-term",
    firstName: personal.firstName,
    lastName: personal.lastName,
    email: personal.email,
    phone: personal.phone,
    data: {
      "SSN (last 4)": personal.ssn.slice(-4),
      "Property Address": `${property.address}, ${property.city}, ${property.state} ${property.zip}`,
      "Address Line 1": property.address,
      "City": property.city,
      "State": property.state,
      "Postal Code": property.zip,
      "Loan Purpose": property.purpose,
      "Loan Amount": Number(property.loanAmount),
      "Purchase Price": `$${Number(property.purchasePrice).toLocaleString()}`,
      "Down Payment": `$${Number(property.downPayment).toLocaleString()}`,
      "Annual Income": `$${Number(financial.annualIncome).toLocaleString()}`,
      "Employer": financial.employer,
      "Years Employed": financial.yearsEmployed,
      ...(attribution ? { Attribution: attribution } : {}),
    },
  };
}

const financialSchema = z.object({
  annualIncome: z.coerce.number().min(10000, "Required"),
  employer: z.string().min(2, "Required"),
  yearsEmployed: z.coerce.number().min(0, "Required"),
});

type StepForm = {
  trigger: (
    name?: undefined,
    options?: { shouldFocus?: boolean },
  ) => Promise<boolean>;
};

export const validateStep = (currentForm: StepForm) =>
  currentForm.trigger(undefined, { shouldFocus: true });

export default function LongTermApplication() {
  const { toast } = useToast();
  const store = useRef(createSessionApplicationStore("fnmb.long-term-application.submission.v1"));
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
  const [step, setStep] = useState(1);
  const [isSubmitted, setIsSubmitted] = useState(initialReceipt.current?.kind === "receipt");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reference, setReference] = useState(
    initialReceipt.current?.kind === "receipt" ? initialReceipt.current.reference : "",
  );
  const submittingRef = useRef(false);
  const attributionRef = useRef<AttributionData | undefined>(undefined);
  const attributionCapturedRef = useRef(false);

  // Forms
  const personalForm = useForm({ resolver: zodResolver(personalSchema), defaultValues: { firstName: "", lastName: "", email: "", phone: "", ssn: "" } });
  const propertyForm = useForm({ resolver: zodResolver(longTermPropertySchema), defaultValues: { address: "", city: "", state: "", zip: "", purchasePrice: 0, downPayment: 0, loanAmount: 0, purpose: "purchase" as const } });
  const financialForm = useForm({ resolver: zodResolver(financialSchema), defaultValues: { annualIncome: 0, employer: "", yearsEmployed: 0 } });

  const nextStep = async (currentForm: StepForm) => {
    const isValid = await validateStep(currentForm);
    if (isValid) {
      setStep(step + 1);
      window.scrollTo(0, 0);
    }
  };

  const submitApplication = async () => {
    if (!claimSubmissionGuard(submittingRef)) return;
    setIsSubmitting(true);
    const isValid = await financialForm.trigger();
    if (!isValid) {
      submittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    const personal = personalForm.getValues();
    const property = propertyForm.getValues();
    const financial = financialForm.getValues();

    try {
      if (!attributionCapturedRef.current) {
        attributionRef.current = readApplicationAttribution();
        attributionCapturedRef.current = true;
      }
      const result = await processApplicationSubmission(buildLongTermPayload(personal, property, financial, attributionRef.current), {
        fetchFn: fetch,
        store: store.current,
        cryptoSubtle: window.crypto.subtle,
        generateKey: () => window.crypto.randomUUID(),
      });
      if (result.type === "success") {
        setReference(result.reference);
        setIsSubmitted(true);
        toast({ title: "Application Submitted", description: "Your long-term mortgage application has been received." });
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
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
          className="bg-white p-10 rounded-2xl shadow-xl max-w-lg text-center"
        >
          <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <h1 className="font-serif text-3xl font-bold text-primary mb-4">Application Received!</h1>
          <p className="text-muted-foreground mb-8">
            Thank you for submitting your information to 1stNMB. A team member may review your file and follow up regarding next steps.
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
              personalForm.reset();
              propertyForm.reset();
              financialForm.reset();
              attributionRef.current = undefined;
              attributionCapturedRef.current = false;
              setStep(1);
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
    <div className="min-h-screen bg-gray-50 pb-24">
      <div className="bg-primary pt-12 pb-24 text-white">
        <div className="container mx-auto px-4 max-w-3xl text-center">
          <h1 className="font-serif text-4xl font-bold mb-4">Long-Term Mortgage Application</h1>
          <p className="text-primary-foreground/80">1stNMB is a California mortgage and real-estate financing broker—not a bank or direct lender. California availability and any financing review are subject to lender criteria, underwriting, eligibility, rates, terms, and approval.</p>
        </div>
      </div>

      <div className="container mx-auto px-4 max-w-3xl -mt-12">
        <div className="bg-white rounded-xl shadow-lg border border-border p-6 md:p-10">
          
          {/* Progress Bar */}
          <div className="flex justify-between mb-10 relative">
            <div className="absolute top-1/2 left-0 w-full h-1 bg-muted -z-10 -translate-y-1/2" />
            <div className={`absolute top-1/2 left-0 h-1 bg-accent -z-10 -translate-y-1/2 transition-all duration-500`} style={{ width: `${((step - 1) / 3) * 100}%` }} />
            
            {[
              { id: 1, icon: User, label: "Personal" },
              { id: 2, icon: Building, label: "Property" },
              { id: 3, icon: DollarSign, label: "Financial" },
              { id: 4, icon: CheckCircle2, label: "Review" }
            ].map((s) => (
              <div key={s.id} className="flex flex-col items-center gap-2 bg-white px-2">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-colors ${step >= s.id ? 'border-accent bg-accent text-primary' : 'border-muted bg-white text-muted-foreground'}`}>
                  <s.icon className="h-5 w-5" />
                </div>
                <span className={`text-xs font-bold uppercase ${step >= s.id ? 'text-primary' : 'text-muted-foreground'}`}>{s.label}</span>
              </div>
            ))}
          </div>

          {/* Form Steps */}
          <div className="space-y-6">
            
            {/* Step 1: Personal */}
            {step === 1 && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                <fieldset className="m-0 min-w-0 border-0 p-0">
                  <legend className="mb-6 block font-serif text-2xl font-bold text-primary">Personal Information</legend>
                  <Form {...personalForm}>
                    <form className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                       <FormField control={propertyForm.control} name="purpose" render={({ field }) => (
                         <FormItem><FormLabel>Loan Purpose</FormLabel><FormControl>
                           <select className="flex h-10 w-full rounded-md border border-input bg-white px-3 py-2 text-sm" {...field} required>
                             <option value="purchase">Purchase</option>
                             <option value="refinance">Refinance</option>
                           </select>
                         </FormControl><FormMessage /></FormItem>
                       )} />
                       <FormField control={propertyForm.control} name="loanAmount" render={({ field }) => (
                         <FormItem><FormLabel>Requested Loan Amount ($)</FormLabel><FormControl><Input type="number" min="1" {...field} /></FormControl><FormMessage /></FormItem>
                       )} />
                     </div>
                     <div className="grid grid-cols-2 gap-4">
                        <FormField control={personalForm.control} name="firstName" render={({ field }) => (
                          <FormItem>
                            <FormLabel>First Name <span aria-hidden="true">*</span></FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                autoComplete="given-name"
                                data-testid="input-first-name"
                                required
                                aria-required="true"
                              />
                            </FormControl>
                            <FormMessage role="alert" />
                          </FormItem>
                        )} />
                        <FormField control={personalForm.control} name="lastName" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Last Name <span aria-hidden="true">*</span></FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                autoComplete="family-name"
                                data-testid="input-last-name"
                                required
                                aria-required="true"
                              />
                            </FormControl>
                            <FormMessage role="alert" />
                          </FormItem>
                        )} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={personalForm.control} name="email" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Email <span aria-hidden="true">*</span></FormLabel>
                            <FormControl>
                              <Input
                                type="email"
                                {...field}
                                autoComplete="email"
                                data-testid="input-email"
                                required
                                aria-required="true"
                              />
                            </FormControl>
                            <FormMessage role="alert" />
                          </FormItem>
                        )} />
                        <FormField control={personalForm.control} name="phone" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Phone <span aria-hidden="true">*</span></FormLabel>
                            <FormControl>
                              <Input
                                type="tel"
                                {...field}
                                autoComplete="tel"
                                data-testid="input-phone"
                                required
                                aria-required="true"
                              />
                            </FormControl>
                            <FormMessage role="alert" />
                          </FormItem>
                        )} />
                      </div>
                      <FormField control={personalForm.control} name="ssn" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Social Security Number <span aria-hidden="true">*</span></FormLabel>
                          <FormControl>
                            <Input
                              type="password"
                              placeholder="XXX-XX-XXXX"
                              {...field}
                              autoComplete="off"
                              data-testid="input-ssn"
                              required
                              aria-required="true"
                            />
                          </FormControl>
                          <FormMessage role="alert" />
                        </FormItem>
                      )} />
                      <Button
                        type="button"
                        size="lg"
                        className="w-full mt-6"
                        data-testid="button-continue-personal"
                        onClick={() => nextStep(personalForm)}
                      >
                        Continue <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                      </Button>
                    </form>
                  </Form>
                </fieldset>
              </motion.div>
            )}

            {/* Step 2: Property */}
            {step === 2 && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                <h2 className="font-serif text-2xl font-bold text-primary mb-6">Property Details</h2>
                <Form {...propertyForm}>
                  <form className="space-y-4">
                    <FormField control={propertyForm.control} name="address" render={({ field }) => (
                      <FormItem><FormLabel>Property Address</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <div className="grid grid-cols-3 gap-4">
                      <FormField control={propertyForm.control} name="city" render={({ field }) => (
                        <FormItem className="col-span-1"><FormLabel>City</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                      )} />
                      <FormField control={propertyForm.control} name="state" render={({ field }) => (
                        <FormItem className="col-span-1"><FormLabel>State</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                      )} />
                      <FormField control={propertyForm.control} name="zip" render={({ field }) => (
                        <FormItem className="col-span-1"><FormLabel>ZIP</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                      )} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <FormField control={propertyForm.control} name="purchasePrice" render={({ field }) => (
                        <FormItem><FormLabel>Purchase Price ($)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                      )} />
                      <FormField control={propertyForm.control} name="downPayment" render={({ field }) => (
                        <FormItem><FormLabel>Down Payment ($)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                      )} />
                    </div>
                    <div className="flex gap-4 mt-6">
                      <Button type="button" variant="outline" onClick={() => setStep(1)}>Back</Button>
                      <Button type="button" size="lg" className="flex-1" onClick={() => nextStep(propertyForm)}>
                        Continue <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  </form>
                </Form>
              </motion.div>
            )}

            {/* Step 3: Financial */}
            {step === 3 && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
                <h2 className="font-serif text-2xl font-bold text-primary mb-6">Financial & Employment</h2>
                <Form {...financialForm}>
                  <form className="space-y-4">
                    <FormField control={financialForm.control} name="annualIncome" render={({ field }) => (
                      <FormItem><FormLabel>Annual Gross Income ($)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={financialForm.control} name="employer" render={({ field }) => (
                      <FormItem><FormLabel>Current Employer</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    <FormField control={financialForm.control} name="yearsEmployed" render={({ field }) => (
                      <FormItem><FormLabel>Years at Employer</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>
                    )} />
                    
                    <div className="flex gap-4 mt-6">
                      <Button type="button" variant="outline" onClick={() => setStep(2)}>Back</Button>
                      <Button type="button" size="lg" className="flex-1" onClick={() => nextStep(financialForm)}>
                        Review Application <ArrowRight className="ml-2 h-4 w-4" />
                      </Button>
                    </div>
                  </form>
                </Form>
              </motion.div>
            )}

            {/* Step 4: Review */}
            {step === 4 && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
                <h2 className="font-serif text-2xl font-bold text-primary mb-2">Review & Submit</h2>
                <p className="text-muted-foreground mb-6">Please review your information before final submission.</p>

                <div className="bg-muted/30 p-6 rounded-lg space-y-6">
                  <div>
                    <h4 className="font-bold border-b pb-2 mb-3">Personal</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="text-muted-foreground">Name:</div>
                      <div className="font-medium">{personalForm.getValues().firstName} {personalForm.getValues().lastName}</div>
                      <div className="text-muted-foreground">Email:</div>
                      <div className="font-medium">{personalForm.getValues().email}</div>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-bold border-b pb-2 mb-3">Property</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="text-muted-foreground">Price:</div>
                      <div className="font-medium">${personalForm.getValues().firstName ? propertyForm.getValues().purchasePrice : ''}</div>
                      <div className="text-muted-foreground">Address:</div>
                      <div className="font-medium">{propertyForm.getValues().address}</div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <Button type="button" variant="outline" onClick={() => setStep(3)}>Back to Edit</Button>
                  <Button type="button" disabled={isSubmitting} size="lg" className="flex-1 bg-accent text-primary hover:bg-accent/90" onClick={submitApplication}>
                    {isSubmitting ? "Submitting…" : "Submit Application"}
                  </Button>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Subject to underwriting, eligibility, lender approval, rates, terms, and availability, which vary. No guaranteed approval, funding, or timing; this is not an offer or commitment.
                </p>
              </motion.div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}