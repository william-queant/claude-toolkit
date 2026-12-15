# Cloudflare D1 and KV Patterns

> Cloudflare D1 (SQLite) and KV from Workers: rules for any language, the TypeScript client API, Rust, Drizzle, migrations, operations, tests and KV caching.

**Type:** Stack Skill (requires `cloudflare` stack)
**Source:** [`stacks/cloudflare/skills/ct-cloudflare-d1-kv/SKILL.md`](../../stacks/cloudflare/skills/ct-cloudflare-d1-kv/SKILL.md)
**Directory Mappings:** `src/db/`, `migrations/`
**File Extensions:** `.sql`

## Overview

D1 is Cloudflare's serverless SQLite database, and KV is an eventually consistent key-value store. Worker setup (config, bindings, the generated `Env`, environments) is in [`ct-cloudflare-workers`](cloudflare-workers.md).

## D1 rules for any language

- Prepared statements with bound parameters. Never concatenate SQL.
- No interactive transactions: writes that must succeed together go in one batch, which runs as a single transaction.
- Upsert with `INSERT … ON CONFLICT … DO UPDATE` or `DO NOTHING`, never `INSERT OR REPLACE`, which deletes the row (cascading to its children) and resets the columns it omits.
- `TEXT` IDs (UUID v7 for time-ordered keys, or nanoid).
- One timestamp representation per database: ISO 8601 `TEXT` or epoch-millisecond `INTEGER`, never both.
- `created_at` and `updated_at` on every table, indexes on `WHERE` and `JOIN` columns, idempotent migrations.

## Client code

| Language | Pattern |
|---|---|
| TypeScript | `env.DB.prepare("… ?1").bind(x).first<T>()`, `.all<T>()`, `.run()`, `env.DB.batch([...])` |
| Rust | `db.prepare(…).bind(&[…])?.first::<T>(None)`, `db.batch(vec![…])` |
| Drizzle | `drizzle(env.DB, { schema })` from `drizzle-orm/d1`, a `sqlite-core` schema with `integer({ mode: "timestamp_ms" })`, `integer({ mode: "boolean" })`, `text({ mode: "json" }).$type<T>()`, `onConflictDoUpdate`, `db.batch([...])` |

## Migrations

```bash
drizzle-kit generate                          # with Drizzle (drizzle.config.ts: dialect "sqlite", out: the migrations folder)
wrangler d1 migrations create DB add_users    # without Drizzle
wrangler d1 migrations apply DB --local       # test locally first
wrangler d1 migrations apply DB --remote      # production: explicit confirmation only
```

`--remote` changes the production database: the skill runs it only after a successful `--local` run and the user's explicit confirmation.

- Without a TTY, drizzle-kit 0.31 exits 0 and writes nothing when a change needs its rename prompt. A CI drift check looks for "No schema changes, nothing to migrate" instead of trusting the exit code.
- drizzle-kit 1.0 writes `migrations/<timestamp>_<name>/migration.sql`: set `migrations_dir` and `"migrations_pattern": "migrations/*/migration.sql"` on the binding, or Wrangler applies nothing. After `drizzle-kit up`, Wrangler sees applied migrations as pending.
- Apply with Wrangler only: `drizzle-kit migrate` (its own `__drizzle_migrations` table) and `push` (no migration file) leave `d1_migrations` out of step.
- `migrations apply` exits 0 when nothing is pending; scripts check for "No migrations to apply".
- `migrations list --remote` creates the `d1_migrations` table when it is missing: it is not read-only.
- With `env` blocks, add `--env <name>`: without it, `DB` is the top-level binding.

## Operations and tests

- Time Travel (`wrangler d1 time-travel info|restore`) restores to any minute of the retention window, on explicit request only. `wrangler d1 export --remote` writes a SQL backup; it blocks other queries while it runs, so explicit request only.
- `getPlatformProxy({ configPath, persist: false, remoteBindings: false })` gives Node-based tests a throwaway local D1 but no migration helper; `@cloudflare/vitest-plugin` applies migrations with `readD1Migrations` and `applyD1Migrations`.
- Database size, queries per invocation, bound parameters and statement length are limited: check the current numbers on Cloudflare's D1 limits page.

## KV, Hyperdrive and performance

- KV is a read-through cache with a TTL on every key, colon-separated keys (`user:{id}:profile`) and invalidation on write; never primary data.
- Hyperdrive pools connections to an external Postgres or MySQL database.
- Collapse round trips: `Promise.all` for independent reads, one `IN (...)` query or batch instead of N+1, `EXPLAIN QUERY PLAN` to confirm index use, `caches.default` for whole GET responses, `ctx.waitUntil` for cache writes, Smart Placement only for Workers that make several sequential calls to one back end (an origin, D1 or Hyperdrive).

| TTL guideline | TTL |
|---|---|
| User profile | 1 hour |
| Session data | 24 hours |
| Config/settings | 5 minutes |
| Public listings | 15 minutes |
