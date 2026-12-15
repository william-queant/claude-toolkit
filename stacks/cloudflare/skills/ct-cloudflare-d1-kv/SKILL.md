---
name: ct-cloudflare-d1-kv
description: Cloudflare D1 (SQLite) and KV from Workers -- rules for any language, the TypeScript client API, Rust, Drizzle, migrations, operations, tests and KV caching. Use when writing D1 queries, a schema or a migration, a Drizzle schema, or a KV cache
---

# D1 and KV Patterns

Worker setup (config, bindings, the generated `Env`, environments) lives in `ct-cloudflare-workers`.

## D1 rules for any language

- Prepared statements with bound parameters (`?1`, `?2`). Never build SQL by concatenating strings.
- D1 has no interactive transactions: no `BEGIN` ... `COMMIT` across awaits. Writes that must succeed or fail together go in one batch, which runs as a single transaction.
- Upsert with `INSERT ... ON CONFLICT (...) DO UPDATE SET ...` or `ON CONFLICT DO NOTHING`. Never `INSERT OR REPLACE`: it deletes the existing row and inserts a new one, so `ON DELETE CASCADE` children go with it (D1 enforces foreign keys) and every column the statement omits falls back to its default.
- IDs are `TEXT`: a UUID (v7 when keys should sort by creation time) or a nanoid, not auto-increment integers.
- One timestamp representation per database: ISO 8601 `TEXT` or `INTEGER` epoch milliseconds, never both. Mixed representations compare and sort wrongly, without any error.
- `created_at` and `updated_at` on every table.
- Index the columns used in `WHERE` and `JOIN`, then check that the planner uses the index (see Performance).
- Idempotent migrations: `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP ... IF EXISTS`.

```sql
INSERT INTO users (id, email, name, created_at, updated_at)
VALUES (?1, ?2, ?3, ?4, ?4)
ON CONFLICT (email) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at;
```

## TypeScript: the D1 client API

```typescript
// first() returns the first row, or null when nothing matches.
const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?1").bind(id).first<User>();

const { results } = await env.DB.prepare("SELECT * FROM users WHERE org_id = ?1 LIMIT ?2")
  .bind(orgId, 50)
  .all<User>();

await env.DB.prepare("UPDATE users SET name = ?1, updated_at = ?2 WHERE id = ?3")
  .bind(name, Date.now(), id)
  .run();

// One transaction: both inserts succeed or neither does.
await env.DB.batch([
  env.DB.prepare("INSERT INTO events (id, name) VALUES (?1, ?2)").bind(eventId, name),
  env.DB.prepare("INSERT INTO event_members (event_id, user_id) VALUES (?1, ?2)").bind(eventId, userId),
]);
```

## Rust (workers-rs)

```rust
let stmt = db.prepare("SELECT * FROM users WHERE id = ?1").bind(&[id.into()])?;
let user = stmt.first::<User>(None).await?;
```

Batch related queries in a single round trip (transactional -- all succeed or all fail):

```rust
let results = db.batch(vec![
    db.prepare("INSERT INTO events (id, name) VALUES (?1, ?2)").bind(&[id.into(), name.into()])?,
    db.prepare("INSERT INTO event_members (event_id, user_id) VALUES (?1, ?2)").bind(&[id.into(), uid.into()])?,
]).await?;
```

## Drizzle

The schema lives in `sqlite-core`. Pick the column modes that match the database's one timestamp representation:

```typescript
// src/db/schema.ts
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    settings: text("settings", { mode: "json" }).$type<{ theme: string }>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("users_created_at_idx").on(table.createdAt)],
);
```

```typescript
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

const db = drizzle(env.DB, { schema });

const user = await db.select().from(schema.users).where(eq(schema.users.id, id)).get();

await db
  .insert(schema.users)
  .values(newUser)
  .onConflictDoUpdate({
    target: schema.users.email,
    set: { name: newUser.name, updatedAt: newUser.updatedAt },
  });

// db.batch runs as one D1 transaction (memberships is another table of the schema).
await db.batch([
  db.insert(schema.users).values(newUser),
  db.insert(schema.memberships).values({ userId: newUser.id, orgId }),
]);
```

`drizzle.config.ts` writes migrations where Wrangler reads them: the binding's `migrations_dir`, `migrations` by default.

```typescript
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
```

drizzle-kit 1.0 writes `migrations/<timestamp>_<name>/migration.sql` instead. Wrangler skips that layout, printing "No migrations to apply" and exiting 0, until the D1 binding sets `"migrations_dir": "migrations"` and `"migrations_pattern": "migrations/*/migration.sql"` (`readD1Migrations` takes the same two as `migrationsDir` and `migrationsPattern`). `drizzle-kit up` renames migrations that already ran, so Wrangler lists them as pending and runs them again: check `wrangler d1 migrations list DB --local` and, if it lists migrations that already ran, stop before any `--remote` apply.

Without a TTY (CI, a hook, an agent's shell), drizzle-kit 0.31 exits 0 and writes nothing when a change needs its rename prompt (a renamed table or column). So:

- When a change renames something, ask the user to run `drizzle-kit generate` in a terminal, or write the migration SQL by hand.
- A CI drift check must not trust the exit code: run `drizzle-kit generate` and fail unless its output says "No schema changes, nothing to migrate".

Apply with Wrangler only: `drizzle-kit migrate` records runs in its own `__drizzle_migrations` table and `push` writes no migration, so either leaves `d1_migrations` out of step.

## Migrations

With Drizzle, `drizzle-kit generate` writes the next migration. Without it:

```bash
wrangler d1 migrations create DB add_users_table   # writes migrations/0001_add_users_table.sql
```

Then, either way:

```bash
wrangler d1 migrations apply DB --local    # test locally first
wrangler d1 migrations apply DB --remote   # production: only after explicit confirmation
```

`--remote` changes the production database: run it only after a successful `--local` run and the user's explicit confirmation.

- `wrangler d1 migrations apply` exits 0 when nothing is pending. A script that needs to know checks the output for "No migrations to apply".
- `wrangler d1 migrations list DB --remote` creates the `d1_migrations` table when it is missing, so it is not read-only: treat it like any other `--remote` command.
- With `env` blocks, add `--env <name>`: without it, `DB` is the top-level binding, not that environment's database.

## Operations

- **Time Travel** restores a database to any minute of the retention window. `wrangler d1 time-travel info DB` shows the current bookmark; `wrangler d1 time-travel restore DB --timestamp=<time>` restores. A restore discards every write made after that point: run it only on the user's explicit request.
- **Backups**: `wrangler d1 export DB --remote --output=backup.sql` writes the schema and the data as SQL. A running export blocks every other query to the database, and Wrangler skips its own prompt in a non-interactive shell: run it only on the user's explicit request, and keep the file out of git.

## Testing

`getPlatformProxy` from `wrangler` gives Node-based tests the bindings of the Wrangler config. With `persist: false` the D1 database is a throwaway one, and `remoteBindings: false` keeps every binding local (it defaults to `true`):

```typescript
import { getPlatformProxy } from "wrangler";

const { env, dispose } = await getPlatformProxy<Env>({ configPath: "wrangler.jsonc", persist: false, remoteBindings: false });
// apply the migrations to env.DB, run the test, then:
await dispose();
```

It has no migration helper: for tests that need the schema, prefer the Vitest plugin below.

Under `@cloudflare/vitest-plugin`, `readD1Migrations` (in the Vitest config) and `applyD1Migrations` from `cloudflare:test` (in a setup file) apply the migrations folder. Miniflare 5 changed its constructor, so recipes that build a `Miniflare` instance the Miniflare 4 way break: prefer the two options above.

## Limits

D1 limits the database size, the queries per Worker invocation, the bound parameters per query and the length of a SQL statement. The first two differ between the Free and Paid plans. Check the current numbers at https://developers.cloudflare.com/d1/platform/limits/ before designing around them.

## KV Conventions

KV is eventually consistent. Use it for read-heavy caching only, not primary data.

### Read-Through Cache

```typescript
async function getUserCached(env: Env, ctx: ExecutionContext, id: string): Promise<User | null> {
  const key = `user:${id}`;
  const cached = await env.CACHE.get<User>(key, "json");
  if (cached) return cached;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?1").bind(id).first<User>();
  if (user) ctx.waitUntil(env.CACHE.put(key, JSON.stringify(user), { expirationTtl: 3600 }));
  return user;
}
```

```rust
async fn get_cached(kv: &KvStore, db: &D1Database, id: &str) -> Result<User> {
    let key = format!("user:{}", id);
    if let Some(cached) = kv.get(&key).text().await? {
        if let Ok(user) = serde_json::from_str::<User>(&cached) { return Ok(user); }
    }
    let user = db.prepare("SELECT * FROM users WHERE id = ?1")
        .bind(&[id.into()])?.first::<User>(None).await?.ok_or(AppError::NotFound)?;
    kv.put(&key, &serde_json::to_string(&user)?)?.expiration_ttl(3600).execute().await?;
    Ok(user)
}
```

Invalidate on writes: ``await env.CACHE.delete(`user:${id}`)`` (Rust: `kv.delete(&format!("user:{}", id)).await?;`).

### Key Naming

Colon-separated hierarchical: `user:{id}`, `user:{id}:profile`, `cache:feed:{uid}:page:{n}`

### TTL Guidelines

| Data | TTL | Reason |
|------|-----|--------|
| User profile | 1h | Infrequent changes |
| Session | 24h | Matches session lifetime |
| Config | 5min | Needs fast propagation |
| Public listings | 15min | Freshness vs load balance |

## Hyperdrive (External Database Acceleration)

Hyperdrive accelerates connections to external PostgreSQL/MySQL databases from Workers by maintaining regional connection pools. Use it when D1 is insufficient and you need a full relational database.

```jsonc
// wrangler.jsonc
{ "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<hyperdrive-config-id>" }] }
```

```typescript
const sql = env.HYPERDRIVE.connectionString;
// Pass to your Postgres/MySQL client (e.g., node-postgres, drizzle)
```

Key points:
- Eliminates per-request TCP/TLS handshake overhead.
- Caches common read queries automatically.
- Always use Hyperdrive for external database connections from Workers.
- Connection pool size is configurable per Hyperdrive config.

## Performance

> _Verified against Cloudflare Workers / D1 / KV (2026-12)._

Latency on Workers is dominated by **network round trips**, not CPU. Every `await` on D1/KV/`fetch` is a hop -- collapse and parallelize them.

### Don't serialize independent round trips

```rust
// BAD: ~2x latency -- two independent reads run back to back
let user = get_user(&db, id).await?;
let prefs = get_prefs(&kv, id).await?;

// GOOD: one round-trip wall-time -- run concurrently
let (user, prefs) = futures::try_join!(get_user(&db, id), get_prefs(&kv, id))?;
```
```typescript
// TS equivalent
const [user, prefs] = await Promise.all([getUser(db, id), getPrefs(kv, id)]);
```

I/O overlaps in the single-threaded isolate, so wall-time approaches the slowest call. (A Worker can have only ~6 connections waiting on response headers at once -- so fan-out is no substitute for collapsing N reads into one query.)

Kill N+1: never loop per-row queries. Use one `IN (...)`/JOIN, or `db.batch()` of selects.

```rust
// BAD: 1 + N round trips
for id in ids { rows.push(db.prepare("SELECT * FROM u WHERE id=?1").bind(&[id.into()])?.first(None).await?); }
// GOOD: 1 round trip
let placeholders = ids.iter().map(|_| "?").collect::<Vec<_>>().join(",");
let users = db.prepare(&format!("SELECT * FROM u WHERE id IN ({placeholders})"))
    .bind(&binds)?.all().await?.results::<User>()?;   // .all() -> D1Result; .results() -> typed rows
```

### Verify the index is actually used

An index exists != the planner uses it. Functions on columns, leading-`%` LIKE, and TEXT/INT mismatches force a SCAN.

```sql
EXPLAIN QUERY PLAN SELECT * FROM users WHERE email = ?1;
-- want: SEARCH users USING INDEX idx_users_email   (NOT: SCAN users)
```

### Cache API for full responses (not just KV)

`caches.default` is data-center-local (contents don't replicate across colos), with no eventual-consistency lag. Use it for whole GET responses (only GET is cacheable); use KV read-through for sub-response values. Fill the cache off the response path with `waitUntil`.

```typescript
const cache = caches.default;
let res = await cache.match(request);
if (!res) {
  res = await render(request);                 // Cache-Control sets TTL
  ctx.waitUntil(cache.put(request, res.clone())); // non-blocking write
}
return res;
```

`cache.put` throws on a non-GET request or a `206` or `Vary: *` response, and never caches a response with `Set-Cookie` (strip the cookie or set `Cache-Control: private=Set-Cookie` first).

Same rule for cache/KV writes and invalidation: `ctx.waitUntil(kv.put(...))` so writes never add to TTFB.

### Stream instead of buffering

Buffering the full body adds total generation time to TTFB. Return a `ReadableStream` (or pipe an upstream body) so bytes flush as produced.

### Smart Placement for back-end-heavy Workers

Smart Placement moves the isolate closer to your **back-end** (origin APIs, the D1 primary, or an external Postgres/MySQL behind Hyperdrive) when latency is dominated by multiple **sequential** calls to it:

```jsonc
// wrangler.jsonc
{ "placement": { "mode": "smart" } }
```

It measures whole-request duration, so D1 round trips count. For read-heavy D1 traffic, read replication through the Sessions API also serves reads from a nearby replica. KV caches hot keys in the data center that reads them, so leave Smart Placement off for single-hop, KV-only, or static-heavy Workers.

## Anti-Patterns

1. **Unbounded queries** -- Always LIMIT. Large results are slow and can hit D1's result-size limit.
2. **Missing indexes** -- D1 is SQLite; no index = full table scan.
3. **KV as primary store** -- Eventually consistent, no queries. Cache only.
4. **Skipping batch** -- Each D1 call is a network round trip, and only a batch is atomic.
5. **KV without TTL** -- Stale data persists indefinitely.
6. **Untested or unconfirmed migrations** -- Always `--local` before `--remote`, and `--remote` only with the user's explicit confirmation.
7. **Sequential awaits on independent reads** -- each is a round trip; use `try_join!`/`Promise.all`.
8. **Per-row query loops (N+1)** -- batch into one `IN (...)`/JOIN or `db.batch()`.
9. **Awaiting cache/KV writes before responding** -- use `ctx.waitUntil()` so puts don't add to TTFB.
10. **Assuming the index is used** -- check `EXPLAIN QUERY PLAN` for `USING INDEX`, not `SCAN`.
11. **Smart Placement for single-hop or KV-only Workers** -- it pays off with several sequential calls to one back end (an origin, D1 or Hyperdrive); for read-heavy D1, also consider read replication (Sessions API).
12. **`INSERT OR REPLACE` as an upsert** -- it deletes the row first; use `ON CONFLICT ... DO UPDATE`.
13. **Two timestamp representations in one database** -- pick ISO 8601 `TEXT` or epoch-millisecond `INTEGER`.

## See Also

- `ct-cloudflare-workers` — Worker config, bindings, the generated `Env`, environments and tests.
- `ct-rust-wasm-patterns` — the same D1 round-trip / `IN`-with-bound-params batching, from the Rust handler side.
