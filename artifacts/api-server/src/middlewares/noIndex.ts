import type { NextFunction, Request, Response } from "express";

/**
 * API responses contain application and inquiry data and must not be indexed.
 *
 * Mount this middleware at `/api` before any body-parser middleware in
 * `src/app.ts`:
 *
 *   app.use("/api", noIndexApiResponses);
 *
 * Mounting at the API prefix keeps this middleware independent from the
 * individual route modules and ensures that parser errors and route 404s get
 * the header too.
 */
export const API_NO_ROBOTS_HEADER = "noindex, nofollow";

export function noIndexApiResponses(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader("X-Robots-Tag", API_NO_ROBOTS_HEADER);
  next();
}

// Keep a descriptive alias available for callers that prefer middleware
// terminology. Both names intentionally point to the same implementation.
export const noIndexApiMiddleware = noIndexApiResponses;