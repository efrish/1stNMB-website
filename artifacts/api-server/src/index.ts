import { logger } from "./lib/logger";
import {
  runStartupGate,
  scheduleStartupFailureExit,
  type StartupGateResult,
} from "./lib/startupGate";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

function logGateFailure(result: Exclude<StartupGateResult, { ok: true }>): void {
  logger.error(
    {
      reasonCode: result.reasonCode,
      missingColumnCount: result.missingColumnCount,
      missingConstraintCount: result.missingConstraintCount,
      issueCount: result.issueCount,
    },
    "API startup gate failed; server and CRM retry job will not start",
  );
}

function failStartup(): void {
  // Keep the process non-zero immediately, then give bounded cleanup/audit
  // flushing time before forcibly terminating hung sockets or pool shutdown.
  scheduleStartupFailureExit(() => {
    const flush = (logger as unknown as { flush?: () => void }).flush;
    if (typeof flush === "function") flush.call(logger);
  });
}

async function startServer(): Promise<void> {
  const gate = await runStartupGate();
  if (!gate.ok) {
    logGateFailure(gate);
    failStartup();
    return;
  }

  logger.info(
    {
      event: "api_startup_gate_ready",
      reasonCode: gate.reasonCode,
      missingColumnCount: gate.missingColumnCount,
      missingConstraintCount: gate.missingConstraintCount,
      issueCount: gate.issueCount,
    },
    "API startup gate passed; starting server",
  );

  // Keep application and worker imports behind the gate. Both modules import
  // database-backed routes and must not initialize when the catalog is unsafe.
  const [{ default: app }, { startCrmRetryJob }] = await Promise.all([
    import("./app"),
    import("./lib/crmRetryJob"),
  ]);

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      failStartup();
      return;
    }

    logger.info({ port }, "Server listening");

    // Start background job that retries failed CRM pushes only after the
    // application has successfully begun listening.
    startCrmRetryJob(logger);
    logger.info("CRM retry job started");
    // Import and start the contact worker only after both the Phase 6 gate
    // and the HTTP listener have succeeded. This remains safe before the
    // authorized contact schema publish because it performs no startup DDL;
    // the gate/database owner controls when the new table is available.
    void import("./lib/contactRetryJob")
      .then(({ startContactRetryJob }) => {
        startContactRetryJob(logger);
        logger.info("Contact CRM retry job started");
      })
      .catch(() => {
        logger.error(
          { reasonCode: "contact-retry-start-failed" },
          "Contact CRM retry worker could not start",
        );
      });
  });
}

try {
  await startServer();
} catch {
  // Keep unexpected startup failures non-sensitive and fail closed. The gate
  // itself returns reason codes; this catch covers module/listener failures.
  logger.error(
    { reasonCode: "startup-error" },
    "API startup failed before server and CRM retry job could start",
  );
  failStartup();
}
