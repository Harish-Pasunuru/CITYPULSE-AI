// Optional PostgreSQL layer.
//
// The application itself does not need a database: cities, scenarios, preferences and the last
// live responses live in versioned LocalStorage envelopes. This module exists only so an operator
// can point the optional health check at a real database. Nothing here connects at import time,
// and nothing throws when DATABASE_URL is absent — the production build must work without a
// database configured.

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export type AppDatabase = ReturnType<typeof drizzle>;

export type DatabaseStatus =
  | { configured: false; status: "not-configured" }
  | { configured: true; status: "connected" }
  | { configured: true; status: "failed"; error: string };

type GlobalWithPool = typeof globalThis & { __citypulsePool?: Pool };

const globalForDb = globalThis as GlobalWithPool;

// Development hot reload would otherwise leak a pool on every module re-evaluation.
let devPool: Pool | null = null;

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Returns the shared pool, creating it on first use. Constructing a Pool does not open a
 * connection; the first query does. Rejects with an explicit error when no URL is configured.
 */
export async function getPool(): Promise<Pool> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (process.env.NODE_ENV === "production") {
    if (!globalForDb.__citypulsePool) {
      globalForDb.__citypulsePool = new Pool({ connectionString });
    }
    return globalForDb.__citypulsePool;
  }

  if (!devPool) {
    devPool = new Pool({ connectionString });
  }
  return devPool;
}

export async function getDb(): Promise<AppDatabase> {
  return drizzle(await getPool());
}

/**
 * Reports the actual state of the optional database. A missing configuration is reported as
 * "not-configured"; a configured but unreachable database is reported as "failed" with the
 * underlying error. This function never returns a success status it did not observe.
 */
export async function checkDatabase(): Promise<DatabaseStatus> {
  if (!databaseConfigured()) {
    return { configured: false, status: "not-configured" };
  }

  try {
    const pool = await getPool();
    const client = await pool.connect();
    try {
      await client.query("select 1");
    } finally {
      client.release();
    }
    return { configured: true, status: "connected" };
  } catch (error) {
    return {
      configured: true,
      status: "failed",
      error: error instanceof Error ? error.message : "Unknown database error",
    };
  }
}
