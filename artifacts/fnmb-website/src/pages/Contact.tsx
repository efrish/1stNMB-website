import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, Phone, MapPin, Building2, AlertTriangle, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { contactSchema, type ContactFormData } from "./Contact.schema";
import { processContactSubmission, type IdempotencyState, type IdempotencyStore } from "./Contact.logic";
import { Redirect, useSearch } from "wouter";
import { getLendingOffer, readLendingAttribution, withOfferContext } from "@/lib/lending-offers";

// Legacy /contact?offer=dscr links now open the dedicated DSCR inquiry form.
export default function Contact() {
  const isLegacyDscr = getLendingOffer(useSearch()) === "dscr";
  if (isLegacyDscr) return <Redirect to="/dscr-inquiry" replace />;
  return <ContactPage />;
}

function ContactPage() {
  // The DSCR submission mode moved to /dscr-inquiry; this form is general-purpose only.
  const offer = undefined as "dscr" | undefined;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{ reference: string; replayed?: boolean } | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // Storage fallback block
  const memoryStore = useRef<IdempotencyState | null>(null);
  const idempStore: IdempotencyStore = {
    get() {
      try {
        const val = sessionStorage.getItem("contact_idemp");
        if (val) return JSON.parse(val);
      } catch {}
      return memoryStore.current;
    },
    set(data) {
      memoryStore.current = data;
      try {
        sessionStorage.setItem("contact_idemp", JSON.stringify(data));
      } catch {}
    },
    clear() {
      memoryStore.current = null;
      try {
        sessionStorage.removeItem("contact_idemp");
      } catch {}
    }
  };

  const form = useForm<ContactFormData>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      preferredContactMethod: "email",
      topic: offer ? "financing" : "general",
      message: "",
      consent: false,
      website: "",
    },
  });

  useEffect(() => {
    if (errorMsg && errorRef.current) {
      errorRef.current.focus();
    }
  }, [errorMsg]);

  async function onSubmit(values: ContactFormData) {
    if (isSubmittingRef.current) return;
    const message = withOfferContext(values.message, offer);
    if (message.length > 5000) {
      form.setError("message", { message: "Please shorten your message to leave room for the loan-review topic (maximum 4,900 characters)." });
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);

    const result = await processContactSubmission(
      { ...values, message, ...(offer ? { topic: "financing" as const } : {}) },
      false, // We already guard synchronously above
      fetch,
      readLendingAttribution,
      idempStore,
      window.crypto.subtle,
      () => window.crypto.randomUUID()
    );

    isSubmittingRef.current = false;
    setIsSubmitting(false);

    if (!result) return;

    if (result.type === "success") {
      setSuccessData({ reference: result.reference, replayed: result.replayed });
    } else if (result.type === "honeypot") {
      // Silently succeed for honeypot
      setSuccessData({ reference: "MSG-000000" });
    } else {
      setErrorMsg(result.message);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <section className="bg-primary py-24 text-white">
        <div className="container mx-auto px-4 text-center">
          <motion.h1
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
            className="font-serif text-4xl md:text-6xl font-bold mb-6"
          >
            {offer ? "Request a DSCR Loan Review" : "Contact Us"}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="text-xl text-primary-foreground/80 max-w-2xl mx-auto"
          >
            {offer ? "Tell us about your rental-property purchase or refinance, property location, rental income, and financing goals. This is a DSCR financing inquiry, not a hard-money application. Please do not include Social Security numbers, account numbers, or other sensitive documents." : "Our mortgage and real-estate financing team can review your goals, answer your questions, and guide you through the process."}
          </motion.p>
        </div>
      </section>

      <section className="py-20">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-3 gap-12">

            {/* Contact Info */}
            <div className="lg:col-span-1 space-y-8">
              <div>
                <h3 className="font-serif text-2xl font-bold text-primary mb-6">Get in Touch</h3>
                <div className="space-y-6">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-accent/20 rounded-full flex items-center justify-center flex-shrink-0">
                      <Phone className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="font-bold text-primary">Call Us</p>
                      <p className="text-muted-foreground">(818) 371-1665</p>
                      <p className="text-sm text-muted-foreground mt-1">Mon-Fri: 8am - 6pm PST</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-accent/20 rounded-full flex items-center justify-center flex-shrink-0">
                      <Mail className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="font-bold text-primary">Email Us</p>
                      <p className="text-muted-foreground">info@1stnmb.com</p>
                      <p className="text-sm text-muted-foreground mt-1">We review inquiries and respond as promptly as possible during business hours.</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-accent/20 rounded-full flex items-center justify-center flex-shrink-0">
                      <MapPin className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="font-bold text-primary">Headquarters</p>
                      <p className="text-muted-foreground">21900 Burbank Blvd., #205<br/>Woodland Hills, CA 91367</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-primary text-white rounded-xl">
                <Building2 className="h-8 w-8 mb-4 text-accent" />
                <h4 className="font-serif font-bold text-xl mb-2">License Information</h4>
                <p className="text-white/80 text-sm leading-relaxed">
                  <span className="font-semibold text-white">Company</span><br/>
                  California DRE Corporation License{" "}
                  <a
                    href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01875449"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-accent"
                  >
                    01875449
                  </a><br/>
                  <a
                    href="https://www.nmlsconsumeraccess.org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-accent"
                  >
                    NMLS Company ID 327221
                  </a>
                  <br/><br/>
                  <span className="font-semibold text-white">Edward Frish</span><br/>
                  California DRE Broker License{" "}
                  <a
                    href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01252271"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-accent"
                  >
                    01252271
                  </a><br/>
                  <a
                    href="https://www.nmlsconsumeraccess.org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-accent"
                  >
                    NMLS Individual ID 1345213
                  </a>
                </p>
                <p className="text-white/80 text-xs leading-relaxed mt-4">
                  Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers. 1stNMB is a mortgage and real-estate financing broker in California.
                </p>
              </div>

              {/* Google Maps Embed */}
              <div className="rounded-xl overflow-hidden border border-border shadow-sm">
                <iframe
                  title="1stNMB Office Location"
                  src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3302.8!2d-118.5814!3d34.1697!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x80c29822a0f1c3e3%3A0x0!2s21900%20Burbank%20Blvd%20%23205%2C%20Woodland%20Hills%2C%20CA%2091367!5e0!3m2!1sen!2sus!4v1700000000000"
                  width="100%"
                  height="220"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </div>

            {/* Form or Success State */}
            <div className="lg:col-span-2 bg-white p-8 rounded-xl shadow-sm border border-border">
              {successData ? (
                <div className="py-12 text-center space-y-6">
                  <div className="mx-auto w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-6">
                    <CheckCircle className="h-8 w-8" />
                  </div>
                  <h3 className="font-serif text-3xl font-bold text-primary">Message Sent Successfully</h3>
                  <p className="text-muted-foreground max-w-md mx-auto">
                    Thank you for reaching out to First Nationwide Mortgage Bankers. We have received your inquiry.
                  </p>

                  <div className="inline-block bg-muted/30 border border-border p-4 rounded-lg mt-6">
                    <p className="text-sm text-muted-foreground mb-1">Your Reference Number</p>
                    <p className="font-mono text-lg font-bold text-primary">{successData.reference}</p>
                  </div>

                  {successData.replayed && (
                    <p className="text-xs text-muted-foreground mt-4">
                      This inquiry was already received earlier.
                    </p>
                  )}

                  <div className="mt-8 pt-8 border-t border-border">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSuccessData(null);
                        form.reset();
                      }}
                    >
                      Send Another Message
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <h3 className="font-serif text-2xl font-bold text-primary mb-6">{offer ? "DSCR Rental-Property Inquiry" : "Send a Message"}</h3>

                  {errorMsg && (
                    <Alert variant="destructive" className="mb-6" tabIndex={-1} ref={errorRef} role="alert">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>{errorMsg}</AlertDescription>
                    </Alert>
                  )}

                  <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">

                      {/* Honeypot field - visually hidden */}
                      <div className="hidden" aria-hidden="true">
                        <FormField
                          control={form.control}
                          name="website"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Website</FormLabel>
                              <FormControl>
                                <Input tabIndex={-1} autoComplete="off" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="grid md:grid-cols-2 gap-6">
                        <FormField
                          control={form.control}
                          name="name"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Full Name</FormLabel>
                              <FormControl>
                                <Input placeholder="John Doe" maxLength={100} {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="topic"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Topic</FormLabel>
                              <FormControl>
                                <select
                                  className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                  {...field}
                                >
                                  <option value="general">General Inquiry</option>
                                  <option value="financing">Financing / Loan Options</option>
                                  <option value="existing-inquiry">Existing Inquiry Update</option>
                                  <option value="privacy">Privacy Request</option>
                                  <option value="accessibility">Accessibility Request</option>
                                </select>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="grid md:grid-cols-2 gap-6">
                        <FormField
                          control={form.control}
                          name="email"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email Address</FormLabel>
                              <FormControl>
                                <Input placeholder="john@example.com" type="email" maxLength={254} {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="phone"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Phone Number</FormLabel>
                              <FormControl>
                                <Input placeholder="(555) 123-4567" type="tel" maxLength={30} {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <FormField
                        control={form.control}
                        name="preferredContactMethod"
                        render={({ field }) => (
                          <FormItem className="space-y-3">
                            <FormLabel id="preferred-contact-label">Preferred Contact Method</FormLabel>
                            <FormControl>
                              <div className="flex flex-col sm:flex-row gap-4" role="radiogroup" aria-labelledby="preferred-contact-label" aria-required="true">
                                <label className="flex items-center gap-2 text-sm cursor-pointer" htmlFor="method-email">
                                  <input
                                    id="method-email"
                                    type="radio"
                                    name={field.name}
                                    value="email"
                                    checked={field.value === "email"}
                                    onChange={field.onChange}
                                    className="h-4 w-4 text-primary"
                                  />
                                  Email
                                </label>
                                <label className="flex items-center gap-2 text-sm cursor-pointer" htmlFor="method-phone">
                                  <input
                                    id="method-phone"
                                    type="radio"
                                    name={field.name}
                                    value="phone"
                                    checked={field.value === "phone"}
                                    onChange={field.onChange}
                                    className="h-4 w-4 text-primary"
                                  />
                                  Phone
                                </label>
                              </div>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="message"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Message</FormLabel>
                            <FormControl>
                              <Textarea
                                placeholder="How can we help you?"
                                className="min-h-[150px] resize-y"
                                maxLength={5000}
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="consent"
                        render={({ field }) => (
                          <FormItem className="flex flex-row items-start space-x-3 space-y-0 p-4 border rounded-lg bg-muted/20">
                            <FormControl>
                              <Checkbox
                                id="consent-checkbox"
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                aria-required="true"
                              />
                            </FormControl>
                            <div className="space-y-1 leading-none">
                              <FormLabel htmlFor="consent-checkbox">
                                I consent to be contacted regarding my inquiry
                              </FormLabel>
                              <p className="text-sm text-muted-foreground">
                                By checking this box, you agree that 1stNMB may contact you by email or phone regarding this specific inquiry.
                              </p>
                            </div>
                          </FormItem>
                        )}
                      />

                      <Button type="submit" size="lg" className="w-full md:w-auto px-8" disabled={isSubmitting}>
                        {isSubmitting ? "Sending..." : "Send Message"}
                      </Button>
                    </form>
                  </Form>
                </>
              )}
            </div>

          </div>
        </div>
      </section>
    </div>
  );
}