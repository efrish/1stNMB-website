import * as z from "zod";

export const contactSchema = z.object({
  name: z.string().min(2, "Name is required").max(100, "Name must be 100 characters or less"),
  email: z.string().email("Invalid email address").max(254, "Email is too long").optional().or(z.literal("")),
  phone: z.string().max(30, "Phone number is too long").optional().or(z.literal("")),
  preferredContactMethod: z.enum(["email", "phone"], { required_error: "Please select a preferred contact method" }),
  topic: z.enum(["general", "financing", "existing-inquiry", "privacy", "accessibility"], { required_error: "Please select a topic" }),
  message: z.string().min(10, "Message must be at least 10 characters").max(5000, "Message must be 5000 characters or less"),
  consent: z.boolean().refine((val) => val === true, {
    message: "You must consent to be contacted",
  }),
  website: z.string().optional(), // honeypot
}).superRefine((data, ctx) => {
  if (data.preferredContactMethod === "email" && (!data.email || !data.email.includes("@"))) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "A valid email is required when email is the preferred contact method.",
      path: ["email"],
    });
  }
  if (data.preferredContactMethod === "phone" && !data.phone) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Phone number is required when phone is the preferred contact method.",
      path: ["phone"],
    });
  }
  if (!data.email && !data.phone) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Please provide either an email or a phone number.",
      path: ["email"],
    });
  }
});

export type ContactFormData = z.infer<typeof contactSchema>;