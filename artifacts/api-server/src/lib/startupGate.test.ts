import { afterEach, describe, expect, it, vi } from "vitest";
import { build } from "esbuild";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PHASE6_CATALOG_PREFLIGHT_SQL } from "@workspace/db/migrations";
import {
  runStartupGate,
  scheduleStartupFailureExit,
  type StartupGateDependencies,
  type StartupGateQueryClient,
} from "./startupGate";

function readyResult() {
  return {
    status: "ready",
    compatible: true,
    complete: true,
    canApply: true,
    missingColumns: [],
    missingConstraints: [],
    issues: [],
  };
}

function dependencyFor(
  result: unknown,
  preflightOverride?: StartupGateDependencies["preflightPhase6Catalog"],
) {
  const query = vi.fn(async (_queryText: string) => ({ rows: [] }));
  const release = vi.fn();
  const client: StartupGateQueryClient = { query, release };
  const end = vi.fn();
  const pool = {
    connect: vi.fn(async () => client),
    end,
  };
  const preflight =
    preflightOverride ??
    vi.fn(async (readClient) => {
      await readClient.query(PHASE6_CATALOG_PREFLIGHT_SQL);
      return result;
    });

  return {
    dependencies: { pool, preflightPhase6Catalog: preflight },
    query,
    release,
    pool,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("runStartupGate", () => {
  it("passes only a complete, compatible ready catalog result", async () => {
    const fixture = dependencyFor(readyResult());

    const result = await runStartupGate({
      loadDependencies: async () => fixture.dependencies,
      timeoutMs: 100,
    });

    expect(result).toEqual({
      ok: true,
      reasonCode: "ready",
      missingColumnCount: 0,
      missingConstraintCount: 0,
      issueCount: 0,
    });
    expect(fixture.query).toHaveBeenCalledTimes(1);
    expect(fixture.query).toHaveBeenCalledWith(PHASE6_CATALOG_PREFLIGHT_SQL);
    expect(fixture.release).toHaveBeenCalledTimes(1);
    expect(fixture.pool.end).not.toHaveBeenCalled();
  });

  it("fails closed when the catalog is missing compatible Phase 6 objects", async () => {
    const fixture = dependencyFor({
      status: "needs-migration",
      compatible: true,
      complete: false,
      canApply: true,
      missingColumns: ["public_reference", "borrower_email_status"],
      missingConstraints: ["applications_public_reference_unique"],
      issues: [],
    });

    const result = await runStartupGate({
      loadDependencies: async () => fixture.dependencies,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      reasonCode: "schema-incomplete",
      missingColumnCount: 2,
      missingConstraintCount: 1,
      issueCount: 0,
    });
    expect(fixture.pool.end).toHaveBeenCalledTimes(1);
  });

  it("fails closed on an incompatible catalog", async () => {
    const fixture = dependencyFor({
      status: "incompatible",
      compatible: false,
      complete: false,
      canApply: false,
      missingColumns: [],
      missingConstraints: [],
      issues: ["a column has an incompatible definition"],
    });

    const result = await runStartupGate({
      loadDependencies: async () => fixture.dependencies,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      reasonCode: "schema-incompatible",
      issueCount: 1,
    });
    expect(fixture.pool.end).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed preflight results without exposing their contents", async () => {
    const fixture = dependencyFor({
      status: "ready",
      compatible: true,
      complete: true,
    });

    const result = await runStartupGate({
      loadDependencies: async () => fixture.dependencies,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      reasonCode: "preflight-malformed",
    });
    expect(fixture.pool.end).toHaveBeenCalledTimes(1);
  });

  it("returns a stable database-error code for a preflight exception", async () => {
    const fixture = dependencyFor(
      readyResult(),
      vi.fn(async () => {
        throw new Error("private database detail");
      }),
    );

    const result = await runStartupGate({
      loadDependencies: async () => fixture.dependencies,
      timeoutMs: 100,
    });

    expect(result).toMatchObject({
      ok: false,
      reasonCode: "database-error",
    });
    expect(result).not.toHaveProperty("error");
    expect(fixture.pool.end).toHaveBeenCalledTimes(1);
  });

  it("bounds a hanging query and does not accept its late success", async () => {
    vi.useFakeTimers();
    const query = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          setTimeout(() => resolve({ rows: [] }), 50);
        }),
    );
    const release = vi.fn();
    const client: StartupGateQueryClient = { query, release };
    const pool = {
      connect: vi.fn(async () => client),
      end: vi.fn(),
    };
    const dependencies: StartupGateDependencies = {
      pool,
      preflightPhase6Catalog: async (readClient) => {
        await readClient.query(PHASE6_CATALOG_PREFLIGHT_SQL);
        return readyResult();
      },
    };

    const pending = runStartupGate({
      loadDependencies: async () => dependencies,
      timeoutMs: 10,
    });
    await vi.advanceTimersByTimeAsync(10);
    const result = await pending;

    expect(result).toMatchObject({ ok: false, reasonCode: "timeout" });
    expect(release).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(50);
    expect(result).toMatchObject({ ok: false, reasonCode: "timeout" });
    expect(pool.end).toHaveBeenCalledTimes(1);
  });

  it("cleans up a connection that resolves after the connect deadline", async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const lateClient: StartupGateQueryClient = {
      query: vi.fn(async () => ({ rows: [] })),
      release,
    };
    const pool = {
      connect: vi.fn(
        () =>
          new Promise<StartupGateQueryClient>((resolve) => {
            setTimeout(() => resolve(lateClient), 50);
          }),
      ),
      end: vi.fn(),
    };
    const dependencies: StartupGateDependencies = {
      pool,
      preflightPhase6Catalog: async () => readyResult(),
    };

    const pending = runStartupGate({
      loadDependencies: async () => dependencies,
      timeoutMs: 10,
    });
    await vi.advanceTimersByTimeAsync(10);
    await expect(pending).resolves.toMatchObject({
      ok: false,
      reasonCode: "timeout",
    });

    await vi.advanceTimersByTimeAsync(50);
    expect(release).toHaveBeenCalledTimes(1);
    expect(pool.end).toHaveBeenCalledTimes(1);
  });

  it("allows independent startups to perform concurrent read-only preflights", async () => {
    let preflightCount = 0;
    const makeDependencies = () => {
      const fixture = dependencyFor(readyResult(), async (readClient) => {
        preflightCount += 1;
        await readClient.query(PHASE6_CATALOG_PREFLIGHT_SQL);
        return readyResult();
      });
      return fixture.dependencies;
    };

    const [first, second] = await Promise.all([
      runStartupGate({
        loadDependencies: async () => makeDependencies(),
        timeoutMs: 100,
      }),
      runStartupGate({
        loadDependencies: async () => makeDependencies(),
        timeoutMs: 100,
      }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(preflightCount).toBe(2);
  });

  it("terminates an isolated hung startup child without listening or starting the worker", async () => {
    const temporaryDirectory = await mkdtemp(
      path.join(tmpdir(), "phase6-startup-gate-"),
    );
    const harnessPath = path.join(temporaryDirectory, "hung-startup.ts");
    const outputPath = path.join(temporaryDirectory, "hung-startup.mjs");
    const startupGatePath = fileURLToPath(new URL("./startupGate.ts", import.meta.url));
    const source = `
      import {
        runStartupGate,
        scheduleStartupFailureExit,
      } from ${JSON.stringify(startupGatePath)};

      let listened = false;
      let workerStarted = false;
      const result = await runStartupGate({
        timeoutMs: 15,
        loadDependencies: async () => ({
          pool: {
            connect: () => new Promise(() => {
              setInterval(() => undefined, 1000);
            }),
            end: () => new Promise(() => {}),
          },
          preflightPhase6Catalog: async () => ({
            status: "ready",
            compatible: true,
            complete: true,
            missingColumns: [],
            missingConstraints: [],
            issues: [],
          }),
        }),
      });

      if (result.ok) {
        listened = true;
        workerStarted = true;
        process.exit(2);
      }

      process.stdout.write(JSON.stringify({
        reasonCode: result.reasonCode,
        listened,
        workerStarted,
      }));
      scheduleStartupFailureExit();
    `;

    try {
      await writeFile(harnessPath, source, "utf8");
      await build({
        entryPoints: [harnessPath],
        bundle: true,
        platform: "node",
        format: "esm",
        outfile: outputPath,
        sourcemap: false,
        logLevel: "silent",
      });

      const startedAt = Date.now();
      const childResult = await new Promise<{
        code: number | null;
        stdout: string;
      }>((resolve, reject) => {
        const child = spawn(process.execPath, [outputPath], {
          env: {},
          stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        child.stdout.on("data", (chunk: Buffer) => {
          stdout += chunk.toString();
        });
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout }));
      });

      expect(Date.now() - startedAt).toBeLessThan(5_000);
      expect(childResult.code).toBe(1);
      expect(JSON.parse(childResult.stdout)).toEqual({
        reasonCode: "timeout",
        listened: false,
        workerStarted: false,
      });
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  });
});

describe("production entrypoint ordering", () => {
  it("does not import, listen, or start the worker when the gate fails", async () => {
    const originalPort = process.env["PORT"];
    const originalExitCode = process.exitCode;
    process.env["PORT"] = "3000";
    process.exitCode = undefined;

    const gate = vi.fn(async () => ({
      ok: false as const,
      reasonCode: "schema-incomplete" as const,
      missingColumnCount: 1,
      missingConstraintCount: 0,
      issueCount: 0,
    }));
    const appFactory = vi.fn();
    const workerFactory = vi.fn();
    const exit = vi.spyOn(process, "exit").mockImplementation((code) => {
      process.exitCode = typeof code === "number" ? code : 1;
      return undefined as never;
    });

    vi.useFakeTimers();
    vi.resetModules();
    vi.doMock("./startupGate", () => ({
      runStartupGate: gate,
      scheduleStartupFailureExit: vi.fn(() => {
        process.exitCode = 1;
        setTimeout(() => process.exit(1), 250);
      }),
    }));
    vi.doMock("./logger", () => ({
      logger: { error: vi.fn(), info: vi.fn() },
    }));
    vi.doMock("../app", () => {
      appFactory();
      return { default: { listen: vi.fn() } };
    });
    vi.doMock("./crmRetryJob", () => {
      workerFactory();
      return { startCrmRetryJob: vi.fn() };
    });
    vi.doMock("./contactRetryJob", () => ({
      startContactRetryJob: vi.fn(),
    }));

    await import("../index");

    expect(gate).toHaveBeenCalledTimes(1);
    expect(appFactory).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    await vi.advanceTimersByTimeAsync(250);
    expect(exit).toHaveBeenCalledWith(1);

    if (originalPort === undefined) delete process.env["PORT"];
    else process.env["PORT"] = originalPort;
    process.exitCode = originalExitCode;
    vi.resetModules();
  });

  it("runs the gate before listen and starts the worker only after listening", async () => {
    const originalPort = process.env["PORT"];
    const originalNodeEnv = process.env["NODE_ENV"];
    const originalExitCode = process.exitCode;
    process.env["PORT"] = "3000";
    process.env["NODE_ENV"] = "production";
    process.exitCode = undefined;
    const events: string[] = [];
    const info = vi.fn();

    const gate = vi.fn(async () => {
      events.push("gate");
      return {
        ok: true as const,
        reasonCode: "ready" as const,
        missingColumnCount: 0,
        missingConstraintCount: 0,
        issueCount: 0,
      };
    });

    vi.resetModules();
    vi.doMock("./startupGate", () => ({ runStartupGate: gate }));
    vi.doMock("./logger", () => ({
      logger: { error: vi.fn(), info },
    }));
    vi.doMock("../app", () => ({
      default: {
        listen: vi.fn((_port: number, callback: () => void) => {
          events.push("listen");
          callback();
        }),
      },
    }));
    vi.doMock("./crmRetryJob", () => ({
      startCrmRetryJob: vi.fn(() => {
        events.push("worker");
      }),
    }));
    vi.doMock("./contactRetryJob", () => ({
      startContactRetryJob: vi.fn(() => {
        events.push("contact-worker");
      }),
    }));

    await import("../index");

    await vi.waitFor(() => {
      expect(events).toEqual(["gate", "listen", "worker", "contact-worker"]);
    });
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "api_startup_gate_ready",
        reasonCode: "ready",
      }),
      "API startup gate passed; starting server",
    );
    expect(process.exitCode).toBeUndefined();

    if (originalPort === undefined) delete process.env["PORT"];
    else process.env["PORT"] = originalPort;
    if (originalNodeEnv === undefined) delete process.env["NODE_ENV"];
    else process.env["NODE_ENV"] = originalNodeEnv;
    process.exitCode = originalExitCode;
    vi.resetModules();
  });
});