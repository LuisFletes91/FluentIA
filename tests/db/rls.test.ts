/**
 * Integration tests for the M0 migration: RLS owner isolation, composite
 * owner foreign keys, allowlist gate, idempotency constraints and cascades.
 * Runs against a throwaway database on TEST_DATABASE_URL (a superuser
 * connection to a local Postgres). Skipped when the variable is not set.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SCENARIOS } from "@/lib/learning/scenarios";

const adminUrl = process.env.TEST_DATABASE_URL;
const root = path.resolve(__dirname, "../..");

const ALICE = { id: randomUUID(), email: "alice@example.test" };
const BOB = { id: randomUUID(), email: "bob@example.test" };
const SCENARIO_ID = SCENARIOS[0]!.id;

describe.skipIf(!adminUrl)("database schema and RLS", () => {
  const dbName = `fluentai_test_${Date.now()}`;
  let db: Client;

  /** Runs fn inside a transaction as the `authenticated` role for userId. Always rolls back. */
  async function as<T>(userId: string | null, fn: (c: Client) => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      await db.query(`set local role ${userId ? "authenticated" : "anon"}`);
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
      return await fn(db);
    } finally {
      await db.query("rollback");
    }
  }

  async function seedSession(userId: string): Promise<string> {
    const { rows } = await db.query(
      "insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation') returning id",
      [userId, SCENARIO_ID],
    );
    return rows[0].id as string;
  }

  beforeAll(async () => {
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`create database ${dbName}`);
    await admin.end();

    const url = new URL(adminUrl!);
    url.pathname = `/${dbName}`;
    db = new Client({ connectionString: url.toString() });
    await db.connect();
    await db.query(readFileSync(path.join(root, "tests/db/supabase-shim.sql"), "utf8"));
    const dir = path.join(root, "supabase/migrations");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      await db.query(readFileSync(path.join(dir, file), "utf8"));
    }
    await db.query("insert into public.allowed_emails (email) values ($1), ($2)", [ALICE.email, BOB.email]);
    for (const user of [ALICE, BOB]) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [user.id, user.email]);
    }
  });

  afterAll(async () => {
    await db?.end();
    if (!adminUrl) return;
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  });

  it("creates a profile for allowlisted sign-ups and rejects others", async () => {
    const { rows } = await db.query("select daily_minutes, target_level from public.profiles where user_id = $1", [ALICE.id]);
    expect(rows).toEqual([{ daily_minutes: 60, target_level: "C1" }]);
    await expect(
      db.query("insert into auth.users (id, email) values ($1, 'intruder@example.test')", [randomUUID()]),
    ).rejects.toThrow(/allowlist/);
  });

  it("lets a user read only their own profile", async () => {
    const rows = await as(ALICE.id, async (c) => (await c.query("select user_id from public.profiles")).rows);
    expect(rows).toEqual([{ user_id: ALICE.id }]);
  });

  it("blocks anonymous access to user data and the catalog", async () => {
    await as(null, async (c) => {
      await expect(c.query("select * from public.profiles")).rejects.toThrow(/permission denied/);
    });
    await as(null, async (c) => {
      await expect(c.query("select * from public.scenarios")).rejects.toThrow(/permission denied/);
    });
  });

  it("prevents updating or deleting another user's rows", async () => {
    const bobSession = await seedSession(BOB.id);
    await as(ALICE.id, async (c) => {
      const updated = await c.query("update public.profiles set daily_minutes = 10 where user_id = $1", [BOB.id]);
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query("delete from public.sessions where id = $1", [bobSession]);
      expect(deleted.rowCount).toBe(0);
    });
    const { rows } = await db.query("select count(*)::int as n from public.sessions where id = $1", [bobSession]);
    expect(rows[0].n).toBe(1);
  });

  it("rejects inserting rows owned by someone else", async () => {
    await as(ALICE.id, async (c) => {
      await expect(
        c.query("insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation')", [BOB.id, SCENARIO_ID]),
      ).rejects.toThrow(/row-level security/);
    });
  });

  it("rejects attaching a turn to another user's session (composite owner FK)", async () => {
    const bobSession = await seedSession(BOB.id);
    await as(ALICE.id, async (c) => {
      await expect(
        c.query(
          "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, 'evt_1', 'user', 'hi')",
          [bobSession, ALICE.id],
        ),
      ).rejects.toThrow(/foreign key/);
    });
  });

  it("deduplicates turns by provider event id within a session", async () => {
    await as(ALICE.id, async (c) => {
      const { rows } = await c.query(
        "insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation') returning id",
        [ALICE.id, SCENARIO_ID],
      );
      const sessionId = rows[0].id as string;
      const insert =
        "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, 'evt_dup', 'user', 'Hello') on conflict (session_id, provider_event_id) do nothing";
      expect((await c.query(insert, [sessionId, ALICE.id])).rowCount).toBe(1);
      expect((await c.query(insert, [sessionId, ALICE.id])).rowCount).toBe(0);
    });
  });

  it("allows only one report per session", async () => {
    await as(ALICE.id, async (c) => {
      const { rows } = await c.query(
        "insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation') returning id",
        [ALICE.id, SCENARIO_ID],
      );
      const insert =
        "insert into public.reports (session_id, user_id, schema_version, prompt_version, payload) values ($1, $2, 1, 'p1', '{}')";
      await c.query(insert, [rows[0].id, ALICE.id]);
      await expect(c.query(insert, [rows[0].id, ALICE.id])).rejects.toThrow(/duplicate key/);
    });
  });

  it("exposes the scenario catalog read-only and hides the allowlist", async () => {
    await as(ALICE.id, async (c) => {
      const { rows } = await c.query("select id from public.scenarios order by id");
      expect(rows.map((r) => r.id)).toEqual(SCENARIOS.map((s) => s.id).sort());
    });
    await as(ALICE.id, async (c) => {
      await expect(c.query("delete from public.scenarios")).rejects.toThrow(/permission denied/);
    });
    await as(ALICE.id, async (c) => {
      await expect(c.query("select * from public.allowed_emails")).rejects.toThrow(/permission denied/);
    });
  });

  it("enforces profile range constraints", async () => {
    await as(ALICE.id, async (c) => {
      await expect(c.query("update public.profiles set daily_minutes = 90 where user_id = $1", [ALICE.id])).rejects.toThrow(
        /check constraint/,
      );
    });
  });

  it("enables RLS on every public table", async () => {
    const { rows } = await db.query(
      "select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity",
    );
    expect(rows).toEqual([]);
  });

  it("M1: orders turns by a monotonic seq and keeps dedupe", async () => {
    await as(ALICE.id, async (c) => {
      const sessionId = (
        await c.query("insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation') returning id", [ALICE.id, SCENARIO_ID])
      ).rows[0].id as string;
      for (const id of ["z-last-alpha", "a-first-alpha", "m-mid-alpha"]) {
        await c.query(
          "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, $3, 'user', 'hi')",
          [sessionId, ALICE.id, id],
        );
      }
      const { rows } = await c.query("select provider_event_id from public.turns where session_id = $1 order by seq", [sessionId]);
      expect(rows.map((r) => r.provider_event_id)).toEqual(["z-last-alpha", "a-first-alpha", "m-mid-alpha"]);
      await expect(
        c.query("insert into public.turns (session_id, user_id, provider_event_id, role, text, seq) values ($1, $2, 'x', 'user', 'hi', 1)", [sessionId, ALICE.id]),
      ).rejects.toThrow(/identity|cannot insert/i);
    });
  });

  it("M1: hides another user's turns, reports and usage events and blocks flagging them", async () => {
    const bobSession = await seedSession(BOB.id);
    const { rows: turn } = await db.query(
      "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, 'bob_evt', 'user', 'Bob speaking') returning id",
      [bobSession, BOB.id],
    );
    await db.query(
      "insert into public.reports (session_id, user_id, schema_version, prompt_version, payload) values ($1, $2, 1, 'p1', '{}')",
      [bobSession, BOB.id],
    );
    await db.query("insert into public.usage_events (user_id, provider, operation, units) values ($1, 'openai', 'realtime_client_secret', 1)", [BOB.id]);

    const bobSessionWithoutReport = await seedSession(BOB.id);
    await as(ALICE.id, async (c) => {
      expect((await c.query("select id from public.turns where id = $1", [turn[0].id])).rows).toEqual([]);
      expect((await c.query("select id from public.reports where session_id = $1", [bobSession])).rows).toEqual([]);
      expect((await c.query("select id from public.usage_events where operation = 'realtime_client_secret'")).rows).toEqual([]);
      const flagged = await c.query("update public.turns set flagged_incorrect = true where id = $1", [turn[0].id]);
      expect(flagged.rowCount).toBe(0);
      await expect(
        c.query("insert into public.reports (session_id, user_id, schema_version, prompt_version, payload) values ($1, $2, 1, 'p', '{}')", [bobSessionWithoutReport, ALICE.id]),
      ).rejects.toThrow(/foreign key/);
    });
    await as(ALICE.id, async (c) => {
      await expect(
        c.query("insert into public.usage_events (user_id, provider, operation, units) values ($1, 'openai', 'x', 1)", [BOB.id]),
      ).rejects.toThrow(/row-level security/);
    });
    const { rows } = await db.query("select flagged_incorrect from public.turns where id = $1", [turn[0].id]);
    expect(rows[0].flagged_incorrect).toBe(false);
  });

  it("M1: lets an owner flag their own turn and count recent usage events", async () => {
    await as(ALICE.id, async (c) => {
      const sessionId = (
        await c.query("insert into public.sessions (user_id, scenario_id, mode) values ($1, $2, 'conversation') returning id", [ALICE.id, SCENARIO_ID])
      ).rows[0].id as string;
      const { rows } = await c.query(
        "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, 'mine', 'user', 'hi') returning id",
        [sessionId, ALICE.id],
      );
      const updated = await c.query("update public.turns set flagged_incorrect = true where id = $1 returning flagged_incorrect", [rows[0].id]);
      expect(updated.rows[0].flagged_incorrect).toBe(true);
      await c.query("insert into public.usage_events (user_id, provider, operation, units) values ($1, 'openai', 'realtime_client_secret', 1)", [ALICE.id]);
      const { rows: count } = await c.query(
        "select count(*)::int as n from public.usage_events where operation = 'realtime_client_secret' and created_at >= now() - interval '1 hour'",
      );
      expect(count[0].n).toBe(1);
    });
  });

  it("cascades all user data when the account is deleted", async () => {
    const temp = { id: randomUUID(), email: "temp@example.test" };
    await db.query("insert into public.allowed_emails (email) values ($1)", [temp.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [temp.id, temp.email]);
    const sessionId = await seedSession(temp.id);
    const { rows: turn } = await db.query(
      "insert into public.turns (session_id, user_id, provider_event_id, role, text) values ($1, $2, 'e1', 'user', 'I go home') returning id",
      [sessionId, temp.id],
    );
    const { rows: pattern } = await db.query(
      "insert into public.error_patterns (user_id, category, pattern_key) values ($1, 'grammar', 'past_simple') returning id",
      [temp.id],
    );
    await db.query(
      "insert into public.error_occurrences (user_id, pattern_id, session_id, turn_id, original, corrected, confidence_label) values ($1, $2, $3, $4, 'I go', 'I went', 'high')",
      [temp.id, pattern[0].id, sessionId, turn[0].id],
    );
    const { rows: card } = await db.query(
      "insert into public.review_cards (user_id, source_pattern_id, expression, meaning_es, example) values ($1, $2, 'head home', 'ir a casa', 'We headed home.') returning id",
      [temp.id, pattern[0].id],
    );
    await db.query("insert into public.review_attempts (user_id, card_id, rating) values ($1, $2, 'good')", [temp.id, card[0].id]);

    await db.query("delete from auth.users where id = $1", [temp.id]);

    const tables = ["profiles", "sessions", "turns", "error_patterns", "error_occurrences", "review_cards", "review_attempts"];
    for (const table of tables) {
      const { rows } = await db.query(`select count(*)::int as n from public.${table} where user_id = $1`, [temp.id]);
      expect({ table, n: rows[0].n }).toEqual({ table, n: 0 });
    }
  });
});
