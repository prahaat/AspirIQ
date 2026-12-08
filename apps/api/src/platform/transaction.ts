import type { Pool, PoolClient } from "pg";

export async function withTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discard = true;
  try {
    await client.query("BEGIN");
    discard = false;
    try {
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        discard = true;
        throw new AggregateError(
          [error, rollbackError],
          "Transaction and rollback failed",
          { cause: rollbackError },
        );
      }
      throw error;
    }
  } finally {
    client.release(discard);
  }
}
