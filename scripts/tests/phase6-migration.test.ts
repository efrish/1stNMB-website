import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  PHASE6_CATALOG_PREFLIGHT_SQL,
  PHASE6_COLUMNS,
  PHASE6_CONSTRAINTS,
  inspectPhase6Catalog,
  preflightPhase6Catalog,
  type Phase6CatalogRow,
} from "../../lib/db/src/migrations/phase6.ts";

const migrationSql = readFileSync(
  new URL("../../lib/db/drizzle/0001_phase6_inquiry_resilience.sql", import.meta.url),
  "utf8",
);

function completeCatalogRows(): Phase6CatalogRow[] {
  return [
    { object_kind: "table", object_name: "applications", data_type: "BASE TABLE" },
    ...PHASE6_COLUMNS.map((column) => ({
      object_kind: "column" as const,
      object_name: column.name,
      data_type: column.dataType,
      is_nullable: column.nullable ? ("YES" as const) : ("NO" as const),
      column_default: column.defaultValue,
      is_generated: "NEVER" as const,
      identity_generation: null,
    })),
    ...PHASE6_CONSTRAINTS.map((constraint) => ({
      object_kind: "constraint" as const,
      object_name: constraint.name,
      index_is_unique: true,
      index_columns: constraint.columns,
      index_predicate: null,
      index_is_valid: true,
      index_is_ready: true,
      index_method: "btree",
      index_options: [0],
      index_is_constraint: true,
      index_nulls_not_distinct: false,
      constraint_type: "u",
      constraint_is_deferrable: false,
      constraint_is_deferred: false,
      constraint_columns: constraint.columns,
    })),
  ];
}

test("the catalog preflight is one fixed read-only catalog query", async () => {
  const rows = completeCatalogRows();
  let queryCount = 0;
  let receivedQuery = "";
  const result = await preflightPhase6Catalog({
    query: async (queryText) => {
      queryCount += 1;
      receivedQuery = queryText;
      return { rows };
    },
  });

  assert.equal(queryCount, 1);
  assert.equal(result.status, "ready");
  assert.equal(result.compatible, true);
  assert.equal(result.complete, true);
  assert.equal(result.canApply, true);
  assert.match(receivedQuery, /information_schema\.tables/);
  assert.match(receivedQuery, /pg_catalog\.pg_index/);
  assert.match(receivedQuery, /pg_catalog\.pg_am/);
  assert.doesNotMatch(receivedQuery, /\bFROM\s+(?:public\.)?applications\b/i);
  assert.doesNotMatch(receivedQuery, /\bSELECT\s+\*/i);
});

test("missing Phase 6 objects produce a safe additive dry-run plan", () => {
  const result = inspectPhase6Catalog([
    { object_kind: "table", object_name: "applications", data_type: "BASE TABLE" },
  ]);

  assert.equal(result.status, "needs-migration");
  assert.equal(result.compatible, true);
  assert.equal(result.canApply, true);
  assert.deepEqual(
    result.missingColumns,
    PHASE6_COLUMNS.map((column) => column.name),
  );
  assert.deepEqual(
    result.missingConstraints,
    PHASE6_CONSTRAINTS.map((constraint) => constraint.name),
  );
});

test("a non-table relation fails closed", () => {
  const result = inspectPhase6Catalog([
    { object_kind: "table", object_name: "applications", data_type: "VIEW" },
  ]);

  assert.equal(result.status, "incompatible");
  assert.equal(result.canApply, false);
  assert.match(result.issues.join("\n"), /not a base table/);
});

test("a wrong present column fails closed rather than being accepted as existing", () => {
  const rows = completeCatalogRows();
  const column = rows.find(
    (row) => row.object_kind === "column" && row.object_name === "public_reference",
  );
  assert.ok(column);
  column.data_type = "integer";

  const result = inspectPhase6Catalog(rows);
  assert.equal(result.status, "incompatible");
  assert.equal(result.compatible, false);
  assert.equal(result.complete, false);
  assert.equal(result.canApply, false);
  assert.match(result.issues[0] ?? "", /public_reference/);
});

test("a generated Phase 6 column fails closed", () => {
  const rows = completeCatalogRows();
  const column = rows.find(
    (row) => row.object_kind === "column" && row.object_name === "public_reference",
  );
  assert.ok(column);
  column.is_generated = "ALWAYS";

  const result = inspectPhase6Catalog(rows);
  assert.equal(result.status, "incompatible");
  assert.equal(result.canApply, false);
  assert.match(result.issues.join("\n"), /public_reference/);
});

test("wrong constraints and duplicate standalone definitions fail closed", () => {
  const wrongNameRows = completeCatalogRows();
  const namedConstraint = wrongNameRows.find(
    (row) =>
      row.object_kind === "constraint" &&
      row.object_name === "applications_public_reference_unique",
  );
  assert.ok(namedConstraint);
  namedConstraint.constraint_columns = ["email"];
  assert.equal(inspectPhase6Catalog(wrongNameRows).status, "incompatible");

  const wrongMethodRows = completeCatalogRows();
  const methodIndex = wrongMethodRows.find(
    (row) =>
      row.object_kind === "constraint" &&
      row.object_name === "applications_public_reference_unique",
  );
  assert.ok(methodIndex);
  methodIndex.index_method = "hash";
  assert.equal(inspectPhase6Catalog(wrongMethodRows).status, "incompatible");

  const duplicateRows = completeCatalogRows();
  duplicateRows.push({
    object_kind: "index",
    object_name: "legacy_public_reference_key",
    index_is_unique: true,
    index_columns: ["public_reference"],
    index_predicate: null,
    index_is_valid: true,
    index_is_ready: true,
    index_method: "btree",
    index_options: [0],
    index_nulls_not_distinct: false,
  });
  const duplicateResult = inspectPhase6Catalog(duplicateRows);
  assert.equal(duplicateResult.status, "incompatible");
  assert.match(duplicateResult.issues.join("\n"), /duplicates the required UNIQUE definition/);
});

test("the reference SQL is transactional, additive, guarded, and repeatable", () => {
  assert.match(migrationSql, /\bBEGIN;/);
  assert.match(migrationSql, /COMMIT;\s*$/);
  assert.match(migrationSql, /LOCK TABLE public\.applications/);
  assert.match(migrationSql, /ADD COLUMN IF NOT EXISTS/);
  assert.match(migrationSql, /ADD CONSTRAINT/);
  assert.match(migrationSql, /RAISE EXCEPTION/);
  assert.match(migrationSql, /IS DISTINCT FROM/);
  assert.match(migrationSql, /indoption\[0\]/);
  assert.match(migrationSql, /indnullsnotdistinct/);
  assert.match(migrationSql, /is_generated/);
  assert.match(PHASE6_CATALOG_PREFLIGHT_SQL, /identity_generation/);
  assert.doesNotMatch(migrationSql, /\b(?:DROP|TRUNCATE|RENAME|UPDATE|DELETE)\b/i);
  assert.ok(PHASE6_CATALOG_PREFLIGHT_SQL.length > 0);

  const firstRun = inspectPhase6Catalog(completeCatalogRows());
  const secondRun = inspectPhase6Catalog(completeCatalogRows());
  assert.deepEqual(secondRun, firstRun);
});

type TestDatabase = InstanceType<typeof PGlite>;

async function withTestDatabase(run: (database: TestDatabase) => Promise<void>): Promise<void> {
  const database = new PGlite();
  try {
    await run(database);
  } finally {
    await database.close();
  }
}

async function scalar(database: TestDatabase, query: string): Promise<number> {
  const result = await database.query<{ count: number }>(query);
  return Number(result.rows[0]?.count ?? 0);
}

test("PGlite applies Phase 6 once, preserves a seeded row, repeats, and preflights actual catalogs", async () => {
  await withTestDatabase(async (database) => {
    await database.exec(`
      CREATE TABLE applications (
        id integer PRIMARY KEY,
        email text,
        public_reference text CONSTRAINT applications_public_reference_unique UNIQUE,
        idempotency_key_hash text CONSTRAINT applications_idempotency_key_hash_unique UNIQUE
      );
      INSERT INTO applications (id, email) VALUES (1, 'synthetic@example.test');
    `);

    await database.exec(migrationSql);
    const seeded = await database.query<{ id: number; email: string }>(
      "SELECT id, email FROM applications",
    );
    assert.deepEqual(seeded.rows, [{ id: 1, email: "synthetic@example.test" }]);
    assert.equal(await scalar(database, "SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.applications'::regclass AND contype = 'u'"), 2);

    let catalogQueries = 0;
    const firstPreflight = await preflightPhase6Catalog({
      query: async (queryText) => {
        catalogQueries += 1;
        const result = await database.query<Phase6CatalogRow>(queryText);
        return { rows: result.rows };
      },
    });
    assert.equal(firstPreflight.status, "ready");
    assert.equal(catalogQueries, 1);

    await database.exec(migrationSql);
    assert.equal(await scalar(database, "SELECT count(*) FROM applications"), 1);
    assert.equal(await scalar(database, "SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.applications'::regclass AND contype = 'u'"), 2);
  });
});

test("PGlite rejects an incompatible column and leaves no partial additions", async () => {
  await withTestDatabase(async (database) => {
    await database.exec("CREATE TABLE applications (id integer PRIMARY KEY, public_reference integer)");
    await assert.rejects(() => database.exec(migrationSql));
    await database.exec("ROLLBACK");
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 2);
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'borrower_email_status'"), 0);
  });
});

test("PGlite rejects a generated column and leaves no partial additions", async () => {
  await withTestDatabase(async (database) => {
    await database.exec(`
      CREATE TABLE applications (
        id integer PRIMARY KEY,
        email text,
        public_reference text GENERATED ALWAYS AS (email) STORED
      )
    `);
    await assert.rejects(() => database.exec(migrationSql));
    await database.exec("ROLLBACK");
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 3);
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'borrower_email_status'"), 0);
  });
});

test("PGlite rejects a mismatched standalone constraint name without replacement", async () => {
  await withTestDatabase(async (database) => {
    await database.exec(`
      CREATE TABLE applications (id integer PRIMARY KEY, email text, public_reference text);
      CREATE UNIQUE INDEX applications_public_reference_unique ON applications (email);
    `);
    await assert.rejects(() => database.exec(migrationSql));
    await database.exec("ROLLBACK");
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 3);
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'idempotency_key_hash'"), 0);
  });
});

test("PGlite rejects a conflicting UNIQUE constraint definition unchanged", async () => {
  await withTestDatabase(async (database) => {
    await database.exec(`
      CREATE TABLE applications (
        id integer PRIMARY KEY,
        email text,
        public_reference text,
        CONSTRAINT applications_public_reference_unique UNIQUE (email)
      );
    `);
    await assert.rejects(() => database.exec(migrationSql));
    await database.exec("ROLLBACK");
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 3);
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'idempotency_key_hash'"), 0);
  });
});

for (const column of ["public_reference", "idempotency_key_hash"] as const) {
  test(`PGlite rejects a wrong-named equivalent UNIQUE constraint for ${column}`, async () => {
    await withTestDatabase(async (database) => {
      await database.exec(`
        CREATE TABLE applications (
          id integer PRIMARY KEY,
          public_reference text,
          idempotency_key_hash text,
          CONSTRAINT legacy_${column}_unique UNIQUE (${column})
        );
      `);
      await assert.rejects(() => database.exec(migrationSql));
      await database.exec("ROLLBACK");
      assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 3);
      assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'borrower_email_status'"), 0);
      assert.equal(await scalar(database, "SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.applications'::regclass AND contype = 'u'"), 1);
    });
  });
}

test("PGlite rolls back all additions when duplicate references reject the UNIQUE constraint", async () => {
  await withTestDatabase(async (database) => {
    await database.exec(`
      CREATE TABLE applications (id integer PRIMARY KEY, public_reference text);
      INSERT INTO applications (id, public_reference) VALUES (1, 'duplicate'), (2, 'duplicate');
    `);
    await assert.rejects(() => database.exec(migrationSql));
    await database.exec("ROLLBACK");
    assert.equal(await scalar(database, "SELECT count(*) FROM information_schema.columns WHERE table_name = 'applications'"), 2);
    assert.equal(await scalar(database, "SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.applications'::regclass AND contype = 'u'"), 0);
    assert.equal(await scalar(database, "SELECT count(*) FROM applications"), 2);
  });
});
