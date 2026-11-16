/**
 * The API startup gate is deliberately read-only. It asks the Phase 6
 * catalog preflight to run its one fixed information_schema/pg_catalog query
 * and never imports the application or retry worker until the result is ready.
 */

export const DEFAULT_STARTUP_GATE_TIMEOUT_MS = 10_000;
export const STARTUP_FAILURE_EXIT_GRACE_MS = 250;

export type StartupGateReasonCode =
  | "ready"
  | "database-url-missing"
  | "dependency-error"
  | "dependency-malformed"
  | "schema-incomplete"
  | "schema-incompatible"
  | "preflight-malformed"
  | "database-error"
  | "timeout";

export interface StartupGateQueryClient {
  query(queryText: string): Promise<unknown>;
  release?(error?: unknown): void;
}

export interface StartupGatePool {
  connect(): Promise<StartupGateQueryClient>;
  end?(): Promise<void> | void;
}

export interface StartupGatePreflightResult {
  status: string;
  compatible: boolean;
  complete: boolean;
  canApply?: boolean;
  missingColumns: readonly string[];
  missingConstraints: readonly string[];
  issues: readonly string[];
}

export interface StartupGateDependencies {
  pool: StartupGatePool;
  preflightPhase6Catalog(
    client: Pick<StartupGateQueryClient, "query">,
  ): Promise<unknown>;
}

export interface StartupGateOptions {
  /**
   * Dependency injection keeps the gate testable without opening a database
   * connection. Production callers use the lazy loader below.
   */
  loadDependencies?: () => Promise<StartupGateDependencies>;
  timeoutMs?: number;
}

interface StartupGateCounts {
  missingColumnCount: number;
  missingConstraintCount: number;
  issueCount: number;
}

export interface StartupGateSuccess extends StartupGateCounts {
  ok: true;
  reasonCode: "ready";
}

export interface StartupGateFailure extends StartupGateCounts {
  ok: false;
  reasonCode: Exclude<StartupGateReasonCode, "ready">;
  status?: "needs-migration" | "incompatible";
}

export type StartupGateResult = StartupGateSuccess | StartupGateFailure;

/**
 * Set a bounded termination fallback after a startup failure. The normal
 * cleanup path gets a short interval to release clients and flush the safe
 * audit event, but a hung socket or pool shutdown must not keep a failed API
 * process alive indefinitely.
 */
export function scheduleStartupFailureExit(beforeExit?: () => void): void {
  process.exitCode = 1;
  setTimeout(() => {
    try {
      beforeExit?.();
    } finally {
      process.exit(1);
    }
  }, STARTUP_FAILURE_EXIT_GRACE_MS);
}

class StartupGateTimeout extends Error {
  constructor() {
    super("startup gate deadline exceeded");
    this.name = "StartupGateTimeout";
  }
}

const EMPTY_COUNTS: StartupGateCounts = {
  missingColumnCount: 0,
  missingConstraintCount: 0,
  issueCount: 0,
};

function failure(
  reasonCode: StartupGateFailure["reasonCode"],
  counts: Partial<StartupGateCounts> = {},
  status?: StartupGateFailure["status"],
): StartupGateFailure {
  return {
    ok: false,
    reasonCode,
    ...EMPTY_COUNTS,
    ...counts,
    ...(status ? { status } : {}),
  };
}

function success(): StartupGateSuccess {
  return {
    ok: true,
    reasonCode: "ready",
    ...EMPTY_COUNTS,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringArray(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    return undefined;
  }
  return value;
}

function inspectPreflight(value: unknown): StartupGateResult {
  if (!isRecord(value)) {
    return failure("preflight-malformed");
  }

  const status = value["status"];
  const compatible = value["compatible"];
  const complete = value["complete"];
  const missingColumns = stringArray(value["missingColumns"]);
  const missingConstraints = stringArray(value["missingConstraints"]);
  const issues = stringArray(value["issues"]);
  const canApply = value["canApply"];

  if (
    (status !== "ready" &&
      status !== "needs-migration" &&
      status !== "incompatible") ||
    typeof compatible !== "boolean" ||
    typeof complete !== "boolean" ||
    missingColumns === undefined ||
    missingConstraints === undefined ||
    issues === undefined ||
    (canApply !== undefined && typeof canApply !== "boolean")
  ) {
    return failure("preflight-malformed");
  }

  const counts = {
    missingColumnCount: missingColumns.length,
    missingConstraintCount: missingConstraints.length,
    issueCount: issues.length,
  };

  if (status === "ready") {
    // A ready result must be internally consistent as well as complete. Do
    // not let a malformed mock or future preflight result open the server.
    if (
      compatible &&
      complete &&
      missingColumns.length === 0 &&
      missingConstraints.length === 0 &&
      issues.length === 0
    ) {
      return success();
    }
    return failure("preflight-malformed", counts);
  }

  if (status === "incompatible" || !compatible) {
    return failure("schema-incompatible", counts, "incompatible");
  }

  return failure("schema-incomplete", counts, "needs-migration");
}

function releaseClient(client: StartupGateQueryClient, destroy: boolean): void {
  if (!client.release) return;

  try {
    // node-postgres destroys a pooled client when release receives an error.
    // The error is intentionally local and is never emitted to logs.
    client.release(destroy ? new Error("startup gate cleanup") : undefined);
  } catch {
    // Cleanup must not turn a safe startup failure into an unhandled error.
  }
}

function closePool(pool: StartupGatePool | undefined): void {
  if (!pool?.end) return;

  try {
    // Do not wait for pool shutdown after a failed gate. A broken database
    // connection must not keep startup alive, and any rejection is not useful
    // to operators compared with the stable reason code already returned.
    const ending = pool.end();
    if (ending && typeof (ending as Promise<void>).catch === "function") {
      void (ending as Promise<void>).catch(() => undefined);
    }
  } catch {
    // The gate has already failed closed; cleanup errors stay non-sensitive.
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof StartupGateTimeout;
}

/**
 * Race one operation against a deadline. If the operation resolves after the
 * deadline, it is deliberately ignored and may run only the supplied cleanup
 * callback. This prevents a late database connection from changing startup
 * state after timeout.
 */
async function withTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  onLateSuccess?: (value: T) => void,
): Promise<T> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = Promise.resolve().then(operation);

  pending.then(
    (value) => {
      if (timedOut) {
        try {
          onLateSuccess?.(value);
        } catch {
          // Late cleanup is best effort and never changes the gate outcome.
        }
      }
    },
    () => {
      // Promise.race below observes the rejection. This handler also prevents
      // a late rejection from becoming an unhandled rejection.
    },
  );

  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new StartupGateTimeout());
    }, timeoutMs);
  });

  try {
    return await Promise.race([pending, deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function loadProductionDependencies(): Promise<StartupGateDependencies> {
  // Keep both imports lazy. @workspace/db validates DATABASE_URL while its
  // module initializes, so importing it before the gate would bypass the
  // explicit missing-environment failure and initialize the app too early.
  const dbModule = await import("@workspace/db");
  const migrationModule = await import("@workspace/db/migrations");

  return {
    pool: dbModule.pool as unknown as StartupGatePool,
    preflightPhase6Catalog:
      migrationModule.preflightPhase6Catalog as StartupGateDependencies["preflightPhase6Catalog"],
  };
}

function validTimeout(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_STARTUP_GATE_TIMEOUT_MS;
  }
  return Math.max(1, Math.floor(value));
}

function hasDatabaseUrl(): boolean {
  return typeof process.env["DATABASE_URL"] === "string" &&
    process.env["DATABASE_URL"].trim().length > 0;
}

function validDependencies(
  value: unknown,
): value is StartupGateDependencies {
  if (!isRecord(value)) return false;
  const pool = value["pool"];
  return (
    isRecord(pool) &&
    typeof pool["connect"] === "function" &&
    (pool["end"] === undefined || typeof pool["end"] === "function") &&
    typeof value["preflightPhase6Catalog"] === "function"
  );
}

async function executePreflight(
  dependencies: StartupGateDependencies,
  deadline: number,
): Promise<unknown> {
  let client: StartupGateQueryClient | undefined;

  client = await withTimeout(
    () => dependencies.pool.connect(),
    remainingBudget(deadline),
    (lateClient) => releaseClient(lateClient, true),
  );

  let destroyClient = false;
  try {
    return await withTimeout(
      () =>
        dependencies.preflightPhase6Catalog({
          query: (queryText) => client!.query(queryText),
        }),
      remainingBudget(deadline),
    );
  } catch (error) {
    destroyClient = isTimeout(error);
    throw error;
  } finally {
    if (client) releaseClient(client, destroyClient);
  }
}

function remainingBudget(deadline: number): number {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new StartupGateTimeout();
  return remaining;
}

/**
 * Run the read-only Phase 6 catalog gate. Every failure returns a stable,
 * non-sensitive reason code and counts only; database errors and catalog
 * defaults are never returned or logged.
 */
export async function runStartupGate(
  options: StartupGateOptions = {},
): Promise<StartupGateResult> {
  const timeoutMs = validTimeout(options.timeoutMs);
  const deadline = Date.now() + timeoutMs;
  const usingProductionLoader = options.loadDependencies === undefined;

  if (usingProductionLoader && !hasDatabaseUrl()) {
    return failure("database-url-missing");
  }

  const loadDependencies =
    options.loadDependencies ?? loadProductionDependencies;

  let dependencies: StartupGateDependencies;
  try {
    dependencies = await withTimeout(
      loadDependencies,
      remainingBudget(deadline),
      (lateDependencies) => {
        if (validDependencies(lateDependencies)) {
          closePool(lateDependencies.pool);
        }
      },
    );
  } catch (error) {
    return failure(isTimeout(error) ? "timeout" : "dependency-error");
  }

  if (!validDependencies(dependencies)) {
    closePool(
      isRecord(dependencies) && isRecord(dependencies["pool"])
        ? (dependencies["pool"] as unknown as StartupGatePool)
        : undefined,
    );
    return failure("dependency-malformed");
  }

  try {
    const rawResult = await executePreflight(dependencies, deadline);
    const result = inspectPreflight(rawResult);
    if (!result.ok) closePool(dependencies.pool);
    return result;
  } catch (error) {
    closePool(dependencies.pool);
    return failure(isTimeout(error) ? "timeout" : "database-error");
  }
}