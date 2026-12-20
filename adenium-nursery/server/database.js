import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import pg from "pg";

// All queries in a transaction use its checked-out connection, including nested
// domain calls. The commerce lock makes stock reservations and expiry atomic.
export async function openDatabase({
  connectionString,
  embedded,
  schema,
} = {}) {
  const context = new AsyncLocalStorage();
  let engine, pool;
  if (embedded) {
    const { PGlite } = await import("@electric-sql/pglite");
    engine = new PGlite(embedded === ":memory:" ? undefined : embedded);
    await engine.waitReady;
  } else {
    if (!connectionString)
      throw new Error(
        "DATABASE_URL is required. Configure a fresh PostgreSQL database.",
      );
    if (schema && !/^test_[a-f0-9]+$/.test(schema))
      throw new Error("Invalid test schema.");
    pool = new pg.Pool({
      connectionString,
      max: 10,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
      statement_timeout: 15000,
      ...(schema ? { options: `-c search_path=${schema}` } : {}),
    });
    pool.on("error", () =>
      console.error("An idle database connection failed."),
    );
    if (schema) await pool.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  }
  let queue = Promise.resolve();
  const exclusive = (fn) => {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  };
  const normalize = (result) => ({
    ...result,
    rows: result.rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key,
          typeof value === "bigint" ? Number(value) : value,
        ]),
      ),
    ),
  });
  // pg returns int8 as strings. Restrict conversion to safe integer columns.
  const numericKeys = new Set([
    "id",
    "sort_order",
    "created",
    "updated",
    "expires",
    "next_try",
    "n",
    "count",
    "sent_at",
    "mfa_until",
    "pending_expires",
    "totp_last_step",
  ]);
  const query = async (sql, values = []) => {
    const client = context.getStore();
    const run = async () => {
      const result = normalize(
        await (client || pool || engine).query(sql, values),
      );
      result.rows = result.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            numericKeys.has(key) &&
            typeof value === "string" &&
            /^-?\d+$/.test(value) &&
            Number.isSafeInteger(Number(value))
              ? Number(value)
              : value,
          ]),
        ),
      );
      return result;
    };
    return engine && !client ? exclusive(run) : run();
  };
  const db = {
    one: async (sql, values) => (await query(sql, values)).rows[0],
    many: async (sql, values) => (await query(sql, values)).rows,
    exec: async (sql, values) => {
      const result = await query(sql, values);
      return {
        changes: result.rowCount ?? result.affectedRows ?? 0,
        rows: result.rows,
      };
    },
    async transaction(fn) {
      if (context.getStore()) return fn();
      const run = async () => {
        const client = pool ? await pool.connect() : engine;
        try {
          await client.query("BEGIN");
          if (pool)
            await client.query("SELECT pg_advisory_xact_lock(46318271)");
          const value = await context.run(client, fn);
          await client.query("COMMIT");
          return value;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          if (pool) client.release();
        }
      };
      return engine ? exclusive(run) : run();
    },
    async close() {
      if (engine) await engine.close();
      else {
        if (schema) await pool.query(`DROP SCHEMA ${schema} CASCADE`);
        await pool.end();
      }
    },
  };
  const sql = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  try {
    const encoding = await db.one('SHOW server_encoding');
    if (encoding.server_encoding !== 'UTF8') throw new Error('Create the PostgreSQL database with UTF8 encoding so plant names and rupee symbols are preserved.');
    await db.transaction(async () => {
      // Separate statements work with pg's extended protocol and embedded PG.
      for (const statement of sql.split(";").filter((s) => s.trim()))
        await db.exec(statement);
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  return db;
}
