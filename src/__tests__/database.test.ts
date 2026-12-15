import { afterEach, describe, expect, it } from "vitest";
import { checkDatabase, databaseConfigured, getDb, getPool } from "@/db";
import { GET } from "@/app/api/health/route";

const ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;

afterEach(() => {
  if (ORIGINAL_DATABASE_URL === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = ORIGINAL_DATABASE_URL;
  }
});

describe("optional database configuration", () => {
  it("does not require a connection string at module load", () => {
    delete process.env.DATABASE_URL;
    expect(databaseConfigured()).toBe(false);
  });

  it("reports not-configured and stays healthy when no database is set", async () => {
    delete process.env.DATABASE_URL;

    await expect(checkDatabase()).resolves.toEqual({
      configured: false,
      status: "not-configured",
    });

    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      database: { configured: false, status: "not-configured" },
    });
  });

  it("reports a real failure when DATABASE_URL points at an unreachable database", async () => {
    process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5599/citypulse_test";

    const health = await checkDatabase();
    expect(health.configured).toBe(true);
    expect(health.status).toBe("failed");
    if (health.status === "failed") {
      expect(health.error).toBeTruthy();
    }

    const response = await GET();
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ ok: false });
  });

  it("refuses to create a pool without a connection string", async () => {
    delete process.env.DATABASE_URL;
    await expect(getPool()).rejects.toThrow(/DATABASE_URL/);
    await expect(getDb()).rejects.toThrow(/DATABASE_URL/);
  });
});
