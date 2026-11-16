import * as z from "zod";

export const contactInquirySchema = z.object({
  reference: z.string(),
  topic: z.string(),
  createdAt: z.string(),
  borrowerEmailStatus: z.string(),
  borrowerEmailAttempts: z.number().int(),
  notificationEmailStatus: z.string(),
  notificationEmailAttempts: z.number().int(),
  crmStatus: z.string(),
  crmAttempts: z.number().int(),
  crmError: z.string().nullable().optional(),
});

export const inquiriesResponseSchema = z.object({
  items: z.array(contactInquirySchema),
});

export type ContactInquiry = z.infer<typeof contactInquirySchema>;

export function parseAdminInquiriesResponse(data: unknown) {
  return inquiriesResponseSchema.safeParse(data);
}
