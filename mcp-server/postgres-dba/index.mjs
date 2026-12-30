import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import pg from "pg";

const { Pool } = pg;

const CONNECTION_STRING =
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@localhost:5432/postgres";

const MAX_ROWS = parseInt(process.env.PG_MCP_MAX_ROWS || "200", 10);

const pool = new Pool({
  connectionString: CONNECTION_STRING,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

function validateReadOnlySql(sql) {
  const cleaned = sql.trim();
  if (!cleaned) throw new Error("La consulta SQL está vacía.");
  if (/\b(DROP|TRUNCATE|DELETE|UPDATE|INSERT|ALTER|CREATE|GRANT|REVOKE)\b/i.test(cleaned)) {
    throw new Error(
      "pg_query es estrictamente SOLO LECTURA (SELECT/WITH). Usa pg_apply_migration para DDL."
    );
  }
}

function validateSafeMigrationSql(sql) {
  const cleaned = sql.trim();
  if (!cleaned) throw new Error("El script SQL de migración está vacío.");
  if (/\bDROP\s+DATABASE\b/i.test(cleaned)) {
    throw new Error("GUARDRAIL: DROP DATABASE está estrictamente prohibido.");
  }
  if (/\bTRUNCATE\b/i.test(cleaned)) {
    throw new Error("GUARDRAIL: TRUNCATE está estrictamente prohibido.");
  }
}

async function runReadOnly(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    const result = await fn(client);
    await client.query("ROLLBACK");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  } finally {
    client.release();
  }
}

const TOOLS = [
  {
    name: "pg_list_tables",
    description:
      "Lista todas las tablas de un esquema PostgreSQL (por defecto 'public') con filas estimadas y tamaño total (tabla + índices).",
    inputSchema: {
      type: "object",
      properties: {
        schema: {
          type: "string",
          description: "Nombre del esquema (por defecto 'public').",
        },
      },
    },
  },
  {
    name: "pg_describe_table",
    description:
      "Inspecciona una tabla PostgreSQL: columnas, tipos, nullability, defaults, claves primarias/foráneas, constraints e índices existentes.",
    inputSchema: {
      type: "object",
      properties: {
        table: {
          type: "string",
          description: "Nombre de la tabla a inspeccionar.",
        },
        schema: {
          type: "string",
          description: "Nombre del esquema (por defecto 'public').",
        },
      },
      required: ["table"],
    },
  },
  {
    name: "pg_query",
    description:
      "Ejecuta una consulta SQL de SOLO LECTURA (SELECT/WITH) dentro de una transacción READ ONLY (máximo 200 filas).",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "Consulta SELECT o WITH de solo lectura.",
        },
      },
      required: ["sql"],
    },
  },
  {
    name: "pg_explain",
    description:
      "Ejecuta EXPLAIN (BUFFERS) o EXPLAIN (ANALYZE, BUFFERS) dentro de una transacción READ ONLY con ROLLBACK para diagnosticar rendimiento e índices.",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "Consulta SELECT/WITH a analizar.",
        },
        analyze: {
          type: "boolean",
          description:
            "Si es true, ejecuta EXPLAIN (ANALYZE, BUFFERS) en transacción READ ONLY (por defecto false).",
        },
      },
      required: ["sql"],
    },
  },
  {
    name: "pg_apply_migration",
    description:
      "Aplica un script SQL de migración/DDL en la base de datos local de desarrollo (bloquea DROP DATABASE y TRUNCATE).",
    inputSchema: {
      type: "object",
      properties: {
        sql: {
          type: "string",
          description: "Sentencias DDL/migración SQL a aplicar en desarrollo local.",
        },
      },
      required: ["sql"],
    },
  },
];

const server = new Server(
  {
    name: "postgres-dba",
    version: "1.0.0",
  },
  {
    capabilities: { tools: {} },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  try {
    if (name === "pg_list_tables") {
      const schema = String(args.schema || "public");
      const rows = await runReadOnly(async (client) => {
        const res = await client.query(
          `SELECT c.relname AS table_name,
                  c.reltuples::bigint AS est_rows,
                  pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
                  pg_size_pretty(pg_indexes_size(c.oid)) AS index_size
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE c.relkind = 'r' AND n.nspname = $1
           ORDER BY c.relname`,
          [schema]
        );
        return res.rows;
      });
      return {
        content: [
          {
            type: "text",
            text:
              rows.length > 0
                ? JSON.stringify(rows, null, 2)
                : `No se encontraron tablas en el esquema '${schema}'.`,
          },
        ],
      };
    }

    if (name === "pg_describe_table") {
      const schema = String(args.schema || "public");
      const table = String(args.table || "");
      const info = await runReadOnly(async (client) => {
        const cols = await client.query(
          `SELECT column_name, data_type, is_nullable, column_default
           FROM information_schema.columns
           WHERE table_schema = $1 AND table_name = $2
           ORDER BY ordinal_position`,
          [schema, table]
        );
        const constraints = await client.query(
          `SELECT conname AS name, contype AS type, pg_get_constraintdef(c.oid) AS definition
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           JOIN pg_namespace n ON n.oid = t.relnamespace
           WHERE n.nspname = $1 AND t.relname = $2`,
          [schema, table]
        );
        const indexes = await client.query(
          `SELECT indexname, indexdef
           FROM pg_indexes
           WHERE schemaname = $1 AND tablename = $2`,
          [schema, table]
        );
        return {
          schema,
          table,
          columns: cols.rows,
          constraints: constraints.rows,
          indexes: indexes.rows,
        };
      });
      return {
        content: [{ type: "text", text: JSON.stringify(info, null, 2) }],
      };
    }

    if (name === "pg_query") {
      const sql = String(args.sql || "");
      validateReadOnlySql(sql);
      const data = await runReadOnly(async (client) => {
        const res = await client.query(sql);
        const truncated = res.rows.length > MAX_ROWS;
        return {
          rowCount: res.rowCount,
          truncated,
          rows: res.rows.slice(0, MAX_ROWS),
        };
      });
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    }

    if (name === "pg_explain") {
      const sql = String(args.sql || "");
      validateReadOnlySql(sql);
      const analyze = Boolean(args.analyze);
      const prefix = analyze
        ? "EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) "
        : "EXPLAIN (BUFFERS, FORMAT TEXT) ";
      const planLines = await runReadOnly(async (client) => {
        const res = await client.query(prefix + sql);
        return res.rows.map((r) => r["QUERY PLAN"]).join("\n");
      });
      return {
        content: [{ type: "text", text: planLines }],
      };
    }

    if (name === "pg_apply_migration") {
      const sql = String(args.sql || "");
      validateSafeMigrationSql(sql);
      const client = await pool.connect();
      try {
        const res = await client.query(sql);
        const summary = Array.isArray(res)
          ? res.map((r) => `${r.command} (rows: ${r.rowCount ?? 0})`).join("; ")
          : `${res.command || "OK"} (rows: ${res.rowCount ?? 0})`;
        return {
          content: [{ type: "text", text: `Migración aplicada correctamente: ${summary}` }],
        };
      } finally {
        client.release();
      }
    }

    return {
      isError: true,
      content: [{ type: "text", text: `Herramienta desconocida: ${name}` }],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error PostgreSQL MCP (${name}): ${err.message}` }],
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
