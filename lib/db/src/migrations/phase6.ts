/**
 * Phase 6 migration catalog preflight.
 *
 * This module has no database connection of its own. Callers provide a
 * read-only query client, so it can run against a catalog replica without a
 * schema-writing path or borrower-row reads.
 */

export const PHASE6_COLUMNS = [
  { name: "public_reference", dataType: "text", nullable: true, defaultValue: null },
  { name: "idempotency_key_hash", dataType: "text", nullable: true, defaultValue: null },
  { name: "idempotency_payload_hash", dataType: "text", nullable: true, defaultValue: null },
  { name: "borrower_email_status", dataType: "text", nullable: false, defaultValue: "'skipped'::text" },
  { name: "borrower_email_attempts", dataType: "integer", nullable: false, defaultValue: "0" },
  {
    name: "borrower_email_last_attempt_at",
    dataType: "timestamp without time zone",
    nullable: true,
    defaultValue: null,
  },
  { name: "borrower_email_error", dataType: "text", nullable: true, defaultValue: null },
  {
    name: "notification_email_status",
    dataType: "text",
    nullable: false,
    defaultValue: "'skipped'::text",
  },
  { name: "notification_email_attempts", dataType: "integer", nullable: false, defaultValue: "0" },
  {
    name: "notification_email_last_attempt_at",
    dataType: "timestamp without time zone",
    nullable: true,
    defaultValue: null,
  },
  { name: "notification_email_error", dataType: "text", nullable: true, defaultValue: null },
] as const;

export const PHASE6_CONSTRAINTS = [
  {
    name: "applications_public_reference_unique",
    columns: ["public_reference"],
  },
  {
    name: "applications_idempotency_key_hash_unique",
    columns: ["idempotency_key_hash"],
  },
] as const;

/**
 * Fixed catalog-only SQL. Constraint rows and their backing indexes are
 * returned separately from standalone indexes so a partial or wrong-named
 * index cannot be mistaken for Drizzle's column-level .unique() constraint.
 */
export const PHASE6_CATALOG_PREFLIGHT_SQL = `
WITH table_rows AS (
  SELECT 'table'::text AS object_kind, t.table_name AS object_name,
    t.table_type AS data_type, NULL::text AS udt_name,
    NULL::text AS is_nullable, NULL::text AS column_default,
    NULL::text AS is_generated, NULL::text AS identity_generation,
    NULL::boolean AS index_is_unique, NULL::text[] AS index_columns,
    NULL::text AS index_predicate, NULL::boolean AS index_is_valid,
    NULL::boolean AS index_is_ready, NULL::text AS index_method,
    NULL::smallint[] AS index_options, NULL::boolean AS index_is_constraint,
    NULL::boolean AS index_nulls_not_distinct, NULL::text AS constraint_type,
    NULL::boolean AS constraint_is_deferrable, NULL::boolean AS constraint_is_deferred,
    NULL::text[] AS constraint_columns
  FROM information_schema.tables AS t
  WHERE t.table_schema = 'public' AND t.table_name = 'applications'
),
column_rows AS (
  SELECT 'column'::text AS object_kind, c.column_name AS object_name,
    c.data_type, c.udt_name, c.is_nullable, c.column_default,
    c.is_generated, c.identity_generation,
    NULL::boolean AS index_is_unique, NULL::text[] AS index_columns,
    NULL::text AS index_predicate, NULL::boolean AS index_is_valid,
    NULL::boolean AS index_is_ready, NULL::text AS index_method,
    NULL::smallint[] AS index_options, NULL::boolean AS index_is_constraint,
    NULL::boolean AS index_nulls_not_distinct, NULL::text AS constraint_type,
    NULL::boolean AS constraint_is_deferrable, NULL::boolean AS constraint_is_deferred,
    NULL::text[] AS constraint_columns
  FROM information_schema.columns AS c
  WHERE c.table_schema = 'public' AND c.table_name = 'applications'
),
constraint_rows AS (
  SELECT 'constraint'::text AS object_kind, constraint_definition.conname AS object_name,
    NULL::text AS data_type, NULL::text AS udt_name, NULL::text AS is_nullable,
    NULL::text AS column_default, NULL::text AS is_generated,
    NULL::text AS identity_generation, backing_index.indisunique AS index_is_unique,
    ARRAY(
      SELECT attribute.attname
      FROM unnest(backing_index.indkey) WITH ORDINALITY AS key(attnum, position)
      LEFT JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = backing_index.indrelid AND attribute.attnum = key.attnum
      ORDER BY key.position
    )::text[] AS index_columns,
    pg_catalog.pg_get_expr(backing_index.indpred, backing_index.indrelid) AS index_predicate,
    backing_index.indisvalid AS index_is_valid, backing_index.indisready AS index_is_ready,
    access_method.amname AS index_method,
    backing_index.indoption::smallint[] AS index_options, true AS index_is_constraint,
    backing_index.indnullsnotdistinct AS index_nulls_not_distinct,
    constraint_definition.contype::text AS constraint_type,
    constraint_definition.condeferrable AS constraint_is_deferrable,
    constraint_definition.condeferred AS constraint_is_deferred,
    ARRAY(
      SELECT attribute.attname
      FROM unnest(constraint_definition.conkey) WITH ORDINALITY AS key(attnum, position)
      LEFT JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = constraint_definition.conrelid AND attribute.attnum = key.attnum
      ORDER BY key.position
    )::text[] AS constraint_columns
  FROM pg_catalog.pg_constraint AS constraint_definition
  JOIN pg_catalog.pg_index AS backing_index
    ON backing_index.indexrelid = constraint_definition.conindid
  JOIN pg_catalog.pg_class AS index_class
    ON index_class.oid = backing_index.indexrelid
  JOIN pg_catalog.pg_class AS table_class
    ON table_class.oid = backing_index.indrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_class.relnamespace
  JOIN pg_catalog.pg_am AS access_method
    ON access_method.oid = index_class.relam
  WHERE table_namespace.nspname = 'public' AND table_class.relname = 'applications'
),
index_rows AS (
  SELECT 'index'::text AS object_kind, index_class.relname AS object_name,
    NULL::text AS data_type, NULL::text AS udt_name, NULL::text AS is_nullable,
    NULL::text AS column_default, NULL::text AS is_generated,
    NULL::text AS identity_generation, index_definition.indisunique AS index_is_unique,
    ARRAY(
      SELECT attribute.attname
      FROM unnest(index_definition.indkey) WITH ORDINALITY AS key(attnum, position)
      LEFT JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = index_definition.indrelid AND attribute.attnum = key.attnum
      ORDER BY key.position
    )::text[] AS index_columns,
    pg_catalog.pg_get_expr(index_definition.indpred, index_definition.indrelid) AS index_predicate,
    index_definition.indisvalid AS index_is_valid, index_definition.indisready AS index_is_ready,
    access_method.amname AS index_method,
    index_definition.indoption::smallint[] AS index_options,
    EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint AS constraint_definition
      WHERE constraint_definition.conindid = index_definition.indexrelid
    ) AS index_is_constraint,
    index_definition.indnullsnotdistinct AS index_nulls_not_distinct,
    NULL::text AS constraint_type, NULL::boolean AS constraint_is_deferrable,
    NULL::boolean AS constraint_is_deferred, NULL::text[] AS constraint_columns
  FROM pg_catalog.pg_index AS index_definition
  JOIN pg_catalog.pg_class AS index_class ON index_class.oid = index_definition.indexrelid
  JOIN pg_catalog.pg_class AS table_class ON table_class.oid = index_definition.indrelid
  JOIN pg_catalog.pg_namespace AS table_namespace ON table_namespace.oid = table_class.relnamespace
  JOIN pg_catalog.pg_am AS access_method ON access_method.oid = index_class.relam
  WHERE table_namespace.nspname = 'public' AND table_class.relname = 'applications'
    AND index_class.relkind = 'i'
)
SELECT object_kind, object_name, data_type, udt_name, is_nullable, column_default,
  is_generated, identity_generation,
  index_is_unique, index_columns, index_predicate, index_is_valid, index_is_ready,
  index_method, index_options, index_is_constraint, index_nulls_not_distinct,
  constraint_type, constraint_is_deferrable, constraint_is_deferred, constraint_columns
FROM table_rows
UNION ALL SELECT object_kind, object_name, data_type, udt_name, is_nullable, column_default,
  is_generated, identity_generation,
  index_is_unique, index_columns, index_predicate, index_is_valid, index_is_ready,
  index_method, index_options, index_is_constraint, index_nulls_not_distinct,
  constraint_type, constraint_is_deferrable, constraint_is_deferred, constraint_columns
FROM column_rows
UNION ALL SELECT object_kind, object_name, data_type, udt_name, is_nullable, column_default,
  is_generated, identity_generation,
  index_is_unique, index_columns, index_predicate, index_is_valid, index_is_ready,
  index_method, index_options, index_is_constraint, index_nulls_not_distinct,
  constraint_type, constraint_is_deferrable, constraint_is_deferred, constraint_columns
FROM constraint_rows
UNION ALL SELECT object_kind, object_name, data_type, udt_name, is_nullable, column_default,
  is_generated, identity_generation,
  index_is_unique, index_columns, index_predicate, index_is_valid, index_is_ready,
  index_method, index_options, index_is_constraint, index_nulls_not_distinct,
  constraint_type, constraint_is_deferrable, constraint_is_deferred, constraint_columns
FROM index_rows
ORDER BY object_kind, object_name
`.trim();

export interface Phase6CatalogRow {
  object_kind: "table" | "column" | "constraint" | "index";
  object_name: string;
  data_type?: string | null;
  udt_name?: string | null;
  is_nullable?: string | null;
  column_default?: string | null;
  is_generated?: string | null;
  identity_generation?: string | null;
  index_is_unique?: boolean | null;
  index_columns?: readonly (string | null)[] | null;
  index_predicate?: string | null;
  index_is_valid?: boolean | null;
  index_is_ready?: boolean | null;
  index_method?: string | null;
  index_options?: readonly number[] | null;
  index_is_constraint?: boolean | null;
  index_nulls_not_distinct?: boolean | null;
  constraint_type?: string | null;
  constraint_is_deferrable?: boolean | null;
  constraint_is_deferred?: boolean | null;
  constraint_columns?: readonly (string | null)[] | null;
}

export interface Phase6CatalogQueryClient {
  query(queryText: string): Promise<{ rows: readonly Phase6CatalogRow[] }>;
}

export type Phase6PreflightStatus = "ready" | "needs-migration" | "incompatible";

export interface Phase6PreflightResult {
  status: Phase6PreflightStatus;
  compatible: boolean;
  complete: boolean;
  canApply: boolean;
  missingColumns: readonly string[];
  missingConstraints: readonly string[];
  issues: readonly string[];
}

function normalizeSqlExpression(expression: string | null | undefined): string {
  let normalized = (expression ?? "").replaceAll('"', "").replace(/\s+/g, " ").trim().toLowerCase();
  while (normalized.startsWith("(") && normalized.endsWith(")")) {
    normalized = normalized.slice(1, -1).trim();
  }
  return normalized;
}

function sameColumns(
  actual: readonly (string | null)[] | null | undefined,
  expected: readonly string[],
): boolean {
  return (
    actual?.length === expected.length &&
    actual.every((column, position) => column === expected[position])
  );
}

function validBackingIndex(row: Phase6CatalogRow): boolean {
  return (
    row.index_is_unique === true &&
    row.index_is_valid === true &&
    row.index_is_ready === true &&
    row.index_method === "btree" &&
    row.index_options?.length === 1 &&
    row.index_options[0] === 0 &&
    row.index_nulls_not_distinct === false &&
    row.index_predicate === null
  );
}

function expectedConstraint(row: Phase6CatalogRow, expected: (typeof PHASE6_CONSTRAINTS)[number]) {
  return (
    row.object_kind === "constraint" &&
    row.constraint_type === "u" &&
    row.constraint_is_deferrable === false &&
    row.constraint_is_deferred === false &&
    sameColumns(row.constraint_columns, expected.columns) &&
    validBackingIndex(row)
  );
}

function sameUniqueDefinition(row: Phase6CatalogRow, expected: (typeof PHASE6_CONSTRAINTS)[number]) {
  return (
    row.index_is_unique === true &&
    row.index_nulls_not_distinct === false &&
    row.index_predicate === null &&
    row.index_columns?.length === expected.columns.length &&
    sameColumns(row.index_columns, expected.columns)
  );
}

export function inspectPhase6Catalog(rows: readonly Phase6CatalogRow[]): Phase6PreflightResult {
  const issues: string[] = [];
  const missingColumns: string[] = [];
  const missingConstraints: string[] = [];
  const tableRows = rows.filter(
    (row) => row.object_kind === "table" && row.object_name === "applications",
  );

  if (tableRows.length === 0) {
    issues.push('Required table "public.applications" is missing.');
  } else if (tableRows.length > 1) {
    issues.push('Catalog returned duplicate rows for table "public.applications".');
  } else if (tableRows[0].data_type !== "BASE TABLE") {
    issues.push(`Required relation "public.applications" is not a base table.`);
  }

  for (const expected of PHASE6_COLUMNS) {
    const matches = rows.filter(
      (row) => row.object_kind === "column" && row.object_name === expected.name,
    );
    if (matches.length === 0) {
      missingColumns.push(expected.name);
      continue;
    }
    if (matches.length > 1) {
      issues.push(`Catalog returned duplicate rows for column "${expected.name}".`);
      continue;
    }
    const actual = matches[0];
    if (
      actual.data_type !== expected.dataType ||
      actual.is_nullable !== (expected.nullable ? "YES" : "NO") ||
      (actual.column_default ?? null) !== expected.defaultValue ||
      actual.is_generated !== "NEVER" ||
      actual.identity_generation !== null
    ) {
      issues.push(`Column "${expected.name}" is incompatible.`);
    }
  }

  for (const expected of PHASE6_CONSTRAINTS) {
    const constraints = rows.filter(
      (row) => row.object_kind === "constraint" && row.object_name === expected.name,
    );
    const namedIndexes = rows.filter(
      (row) => row.object_kind === "index" && row.object_name === expected.name,
    );

    if (constraints.length === 0) {
      missingConstraints.push(expected.name);
    } else if (constraints.length > 1 || !expectedConstraint(constraints[0], expected)) {
      issues.push(`Constraint "${expected.name}" has an incompatible definition.`);
    }
    if (namedIndexes.some((index) => index.index_is_constraint !== true)) {
      issues.push(`Standalone index "${expected.name}" cannot replace a UNIQUE constraint.`);
    }

    for (const duplicate of rows) {
      if (
        duplicate.object_name !== expected.name &&
        (duplicate.object_kind === "constraint" || duplicate.object_kind === "index") &&
        sameUniqueDefinition(duplicate, expected)
      ) {
        issues.push(
          `Object "${duplicate.object_name}" duplicates the required UNIQUE definition for "${expected.name}".`,
        );
      }
    }
  }

  const compatible = issues.length === 0;
  const complete = compatible && missingColumns.length === 0 && missingConstraints.length === 0;
  return {
    status: !compatible ? "incompatible" : complete ? "ready" : "needs-migration",
    compatible,
    complete,
    canApply: compatible,
    missingColumns,
    missingConstraints,
    issues,
  };
}

export async function preflightPhase6Catalog(
  client: Phase6CatalogQueryClient,
): Promise<Phase6PreflightResult> {
  const result = await client.query(PHASE6_CATALOG_PREFLIGHT_SQL);
  return inspectPhase6Catalog(result.rows);
}