import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import http from "node:http";

const state = vi.hoisted(() => ({
  rows: [
    {
      reference: "FNMB-C-ADMIN-1",
      topic: "privacy",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      borrowerEmailStatus: "skipped",
      borrowerEmailAttempts: 0,
      notificationEmailStatus: "sent",
      notificationEmailAttempts: 1,
      crmStatus: "ambiguous",
      crmAttempts: 1,
      crmError: "http_503",
      name: "Private Name",
      email: "private@example.com",
      message: "Private message",
      id: 77,
      payloadHash: "private-hash",
    },
  ],
  table: {
    id: "id",
    reference: "reference",
    topic: "topic",
    createdAt: "createdAt",
    borrowerEmailStatus: "borrowerEmailStatus",
    borrowerEmailAttempts: "borrowerEmailAttempts",
    notificationEmailStatus: "notificationEmailStatus",
    notificationEmailAttempts: "notificationEmailAttempts",
    crmStatus: "crmStatus",
    crmAttempts: "crmAttempts",
    crmError: "crmError",
  },
}));

vi.mock("drizzle-orm", () => ({
  desc: (field: unknown) => ({ kind: "desc", field }),
  lt: (field: unknown, value: unknown) => ({ kind: "lt", field, value }),
}));

vi.mock("@workspace/db", () => ({
  contactInquiriesTable: state.table,
  db: {
    select: () => ({
      from: () => ({
        orderBy: () => ({
          limit: async () => state.rows,
        }),
      }),
    }),
  },
}));

vi.mock("./admin", () => ({
  requireAdminAuth: (req: any, res: any, next: any) => {
    if (req.headers.authorization !== "Bearer test-admin") {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  },
}));

import contactAdminRouter from "./contact-admin";

let server: http.Server;
let port: number;

function get(path: string, authorization?: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
        headers: authorization ? { authorization } : {},
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, body: body ? JSON.parse(body) : {} }),
        );
      },
    );
    request.on("error", reject);
    request.end();
  });
}

beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => {
    (req as any).log = { error: vi.fn() };
    next();
  });
  app.use(contactAdminRouter);
  server = await new Promise<http.Server>((resolve, reject) => {
    const value = app.listen(0, "127.0.0.1", () => resolve(value));
    value.on("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind test server");
  port = address.port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe("contact admin projection", () => {
  it("reuses auth and exposes statuses without personal details or internal ids", async () => {
    const unauthorized = await get("/admin/contact-inquiries");
    expect(unauthorized.status).toBe(401);

    const response = await get("/admin/contact-inquiries", "Bearer test-admin");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [
        {
          reference: "FNMB-C-ADMIN-1",
          topic: "privacy",
          createdAt: "2026-01-01T00:00:00.000Z",
          borrowerEmailStatus: "skipped",
          borrowerEmailAttempts: 0,
          notificationEmailStatus: "sent",
          notificationEmailAttempts: 1,
          crmStatus: "ambiguous",
          crmAttempts: 1,
          crmError: "http_503",
        },
      ],
    });
    expect(JSON.stringify(response.body)).not.toContain("Private Name");
    expect(JSON.stringify(response.body)).not.toContain("private@example.com");
    expect(JSON.stringify(response.body)).not.toContain("private-hash");
    expect(JSON.stringify(response.body)).not.toContain('"id"');
  });
});