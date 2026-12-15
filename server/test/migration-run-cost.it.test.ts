import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, migrateUpTo, type PgFixture } from './helpers/pg.js';
import { runMigrations } from '../src/db/migrate.js';
import { createDb, type DbHandle } from '../src/db/client.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('AC-S1 migration: agent_runs.cost_usd', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-S1: schema: cost_usd is double precision, nullable, no default', async () => {
    const rows = await pg.handle.sql<
      { data_type: string; is_nullable: string; column_default: string | null }[]
    >`
      SELECT data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'agent_runs' AND column_name = 'cost_usd'`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.data_type).toBe('double precision');
    expect(rows[0]!.is_nullable).toBe('YES');
    expect(rows[0]!.column_default).toBeNull();
  });
});

d('AC-S8 migration: agent_runs.multi_run_id', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-S8: schema: multi_run_id is uuid, nullable, FK to multi_agent_runs ON DELETE SET NULL', async () => {
    const cols = await pg.handle.sql<{ data_type: string; is_nullable: string }[]>`
      SELECT data_type, is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'agent_runs' AND column_name = 'multi_run_id'`;
    expect(cols).toHaveLength(1);
    expect(cols[0]!.data_type).toBe('uuid');
    expect(cols[0]!.is_nullable).toBe('YES');

    const fks = await pg.handle.sql<{ confdeltype: string; target: string }[]>`
      SELECT c.confdeltype, c.confrelid::regclass::text AS target
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.conrelid = 'agent_runs'::regclass AND a.attname = 'multi_run_id'`;
    expect(fks).toHaveLength(1);
    expect(fks[0]!.target).toBe('multi_agent_runs');
    expect(fks[0]!.confdeltype).toBe('n');
  });
});

d('AC-S1 migration: upgrade path + idempotency', () => {
  let container: StartedPostgreSqlContainer;
  let url: string;
  let handle: DbHandle;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('devdigest')
      .withUsername('devdigest')
      .withPassword('devdigest')
      .start();
    url = container.getConnectionUri();
    await migrateUpTo(url, '0009_complex_runaways');
    handle = createDb(url, { max: 2 });
  });
  afterAll(async () => {
    await handle?.close();
    await container?.stop();
  });

  it('AC-S1: upgrade keeps a legacy run row with cost_usd NULL and its tokens', async () => {
    // Legacy schema (≤ 0009): no cost_usd column yet.
    const [ws] = await handle.sql<{ id: string }[]>`
      INSERT INTO workspaces (name) VALUES ('legacy') RETURNING id`;
    const [run] = await handle.sql<{ id: string }[]>`
      INSERT INTO agent_runs (workspace_id, provider, model, status, tokens_in, tokens_out)
      VALUES (${ws!.id}, 'openai', 'gpt-4.1', 'done', 9000, 119)
      RETURNING id`;

    await runMigrations(url);

    const [row] = await handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, run!.id));
    expect(row).toBeDefined();
    expect(row!.tokensIn).toBe(9000);
    expect(row!.tokensOut).toBe(119);
    expect(row!.costUsd).toBeNull();
    expect(row!.multiRunId).toBeNull();

    await handle.sql`UPDATE agent_runs SET cost_usd = 0.0013 WHERE id = ${run!.id}`;
    const [updated] = await handle.db
      .select({ costUsd: t.agentRuns.costUsd })
      .from(t.agentRuns)
      .where(eq(t.agentRuns.id, run!.id));
    expect(typeof updated!.costUsd).toBe('number');
    expect(updated!.costUsd).toBeCloseTo(0.0013, 10);
  });

  it('AC-S1: re-running all migrations is idempotent', async () => {
    await expect(runMigrations(url)).resolves.toBeUndefined();
    await expect(runMigrations(url)).resolves.toBeUndefined();
    const rows = await handle.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM agent_runs`;
    expect(rows[0]!.count).toBe(1);
  });
});

d('AC-SRV1 migration: agent_runs severity counts', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-SRV1: critical/warning/suggestion_count are integer, nullable, no default', async () => {
    const rows = await pg.handle.sql<
      { column_name: string; data_type: string; is_nullable: string; column_default: string | null }[]
    >`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'agent_runs'
        AND column_name IN ('critical_count', 'warning_count', 'suggestion_count')`;
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      expect(r.data_type).toBe('integer');
      expect(r.is_nullable).toBe('YES');
      expect(r.column_default).toBeNull();
    }
  });
});

d('AC-SRV1 migration: legacy rows survive with NULL counts', () => {
  let container: StartedPostgreSqlContainer;
  let url: string;
  let handle: DbHandle;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16')
      .withDatabase('devdigest')
      .withUsername('devdigest')
      .withPassword('devdigest')
      .start();
    url = container.getConnectionUri();
    await migrateUpTo(url, '0011_lonely_risque');
    handle = createDb(url, { max: 2 });
  });
  afterAll(async () => {
    await handle?.close();
    await container?.stop();
  });

  it('AC-SRV1: upgrade keeps an existing run with all three counts NULL', async () => {
    const [ws] = await handle.sql<{ id: string }[]>`
      INSERT INTO workspaces (name) VALUES ('legacy2') RETURNING id`;
    const [run] = await handle.sql<{ id: string }[]>`
      INSERT INTO agent_runs (workspace_id, provider, model, status, findings_count)
      VALUES (${ws!.id}, 'openai', 'gpt-4.1', 'done', 4) RETURNING id`;
    await runMigrations(url);
    const [row] = await handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, run!.id));
    expect(row!.findingsCount).toBe(4);
    expect(row!.criticalCount).toBeNull();
    expect(row!.warningCount).toBeNull();
    expect(row!.suggestionCount).toBeNull();
  });
});
