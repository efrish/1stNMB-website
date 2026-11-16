import { afterEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

vi.mock("@workspace/db", () => ({
  contactInquiriesTable: {},
  db: {},
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: vi.fn() },
}));

vi.stubGlobal("fetch", fetchMock);

import {
  sendContactToCrm,
  type ContactInquiryDeliveryRecord,
} from "./contactDelivery";

const contact: ContactInquiryDeliveryRecord = {
  id: 17,
  reference: "FNMB-C-ENVELOPE-1",
  name: "Jane Q Public",
  email: "jane@example.com",
  phone: "+18185551234",
  topic: "financing",
  message: "Please call me.",
  preferredContactMethod: "phone",
  consent: true,
  consentDetails: { version: "contact-inquiry.v1" },
  attribution: null,
};

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
});

describe("contact CRM envelope", () => {
  it("matches the additive receiver envelope without pretending this is a loan", async () => {
    vi.stubEnv("CRM_CONTACT_WEBHOOK_URL", "https://crm.test/webhook");
    vi.stubEnv("CRM_WEBHOOK_SECRET", "test-secret");
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await sendContactToCrm(contact);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0] as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(url).toBe("https://crm.test/webhook");
    expect(request.headers).toMatchObject({
      "X-Webhook-Secret": "test-secret",
      "Idempotency-Key": "fnmb-contact-FNMB-C-ENVELOPE-1",
      "X-Idempotency-Key": "fnmb-contact-FNMB-C-ENVELOPE-1",
    });
    expect(JSON.parse(request.body)).toMatchObject({
      source: "fnmb-website",
      applicationId: null,
      contactId: "contact-FNMB-C-ENVELOPE-1",
      type: "contact",
      publicReference: "FNMB-C-ENVELOPE-1",
      idempotencyKey: "fnmb-contact-FNMB-C-ENVELOPE-1",
      firstName: "Jane",
      lastName: "Q Public",
      name: "Jane Q Public",
      email: "jane@example.com",
      phone: "+18185551234",
      contactIntent: "financing",
    });
  });

  it("maps approved optional phone and mononym fields without fabrication", async () => {
    vi.stubEnv("CRM_CONTACT_WEBHOOK_URL", "https://crm.test/webhook");
    vi.stubEnv("CRM_WEBHOOK_SECRET", "test-secret");
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await sendContactToCrm({ ...contact, name: "Cher", phone: null });

    const body = JSON.parse(fetchMock.mock.calls[0]?.[1].body as string);
    expect(body).toMatchObject({
      firstName: "Cher",
      name: "Cher",
      email: "jane@example.com",
      type: "contact",
    });
    expect(body).not.toHaveProperty("lastName");
    expect(body).not.toHaveProperty("phone");
  });
});