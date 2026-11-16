import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { noIndexApiResponses } from "./middlewares/noIndex";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use("/api", noIndexApiResponses);
// Keep the bounded public inquiry parsers ahead of the legacy parser without
// changing existing /applications behavior or its limit.
app.use("/api/hard-money-inquiries", express.json({ limit: "16kb" }));
app.use("/api/contact-inquiries", express.json({ limit: "16kb" }));
app.use(
  "/api/contact-inquiries",
  (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction,
  ): void => {
    const parserError = error as { type?: unknown; status?: unknown };
    if (parserError.type === "entity.too.large" || parserError.status === 413) {
      res.status(413).json({ error: "Payload too large" });
      return;
    }
    if (error instanceof SyntaxError && "body" in error) {
      res.status(400).json({ error: "Malformed JSON" });
      return;
    }
    next(error);
  },
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
