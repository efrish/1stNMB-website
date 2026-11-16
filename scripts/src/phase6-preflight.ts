export {};

/**
 * Read-only Phase 6 dry-run. This command intentionally has no migration
 * execution path. Set DATABASE_URL only for the database whose catalogs are
 * being reviewed; the preflight sends one fixed information_schema/pg_catalog
 * query and never reads application rows.
 */
const dbPackageName = "@workspace/db";
const migrationPackageName = "@workspace/db/migrations";
const { pool } = (await import(dbPackageName)) as {
  pool: {
    query(queryText: string): Promise<unknown>;
    end(): Promise<void>;
  };
};
const { preflightPhase6Catalog } = (await import(migrationPackageName)) as {
  preflightPhase6Catalog(client: {
    query(queryText: string): Promise<unknown>;
  }): Promise<{
    status: string;
    compatible: boolean;
    complete: boolean;
    canApply: boolean;
    missingColumns: readonly string[];
    missingConstraints: readonly string[];
    issues: readonly string[];
  }>;
};

try {
  const result = await preflightPhase6Catalog({
    query: (queryText) => pool.query(queryText),
  });

  console.log(JSON.stringify(result, null, 2));

  if (result.status === "incompatible") {
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
