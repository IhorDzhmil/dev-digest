import { sql } from 'drizzle-orm';
import type { PgFixture } from './pg.js';

/**
 * Run `work` while every `op` (INSERT by default) on `table` fails, to simulate a write that
 * breaks halfway through a sequence. The trigger is always removed afterwards.
 * `when` narrows it, e.g. `NEW.key = 'boom'`.
 */
export async function withFailingWrite<T>(
  db: PgFixture['handle']['db'],
  table: string,
  work: () => Promise<T>,
  { op = 'INSERT', when = 'true' }: { op?: 'INSERT' | 'DELETE'; when?: string } = {},
): Promise<T> {
  const target = sql.identifier(table);
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION test_fail_write() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'simulated write failure'; END $$ LANGUAGE plpgsql`);
  await db.execute(
    sql`CREATE TRIGGER test_fail_write BEFORE ${sql.raw(op)} ON ${target}
        FOR EACH ROW WHEN (${sql.raw(when)}) EXECUTE FUNCTION test_fail_write()`,
  );
  try {
    return await work();
  } finally {
    await db.execute(sql`DROP TRIGGER test_fail_write ON ${target}`);
  }
}
