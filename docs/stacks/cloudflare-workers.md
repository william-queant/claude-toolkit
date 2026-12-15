# Cloudflare Workers

> Cloudflare Workers with Wrangler: configuration, entry point, generated types, secrets, environments, Cloudflare Access, runtime rules and tests.

**Type:** Stack Skill (requires `cloudflare` stack)
**Source:** [`stacks/cloudflare/skills/ct-cloudflare-workers/SKILL.md`](../../stacks/cloudflare/skills/ct-cloudflare-workers/SKILL.md)
**Directory Mappings:** `wrangler.jsonc`, `wrangler.json`, `wrangler.toml`
**File Extensions:** _(none — keyed on config files and content)_

## Overview

The `cloudflare` stack ships two skills: this one for the Worker itself, and [`ct-cloudflare-d1-kv`](cloudflare-d1-kv.md) for D1, KV and Hyperdrive. The examples are TypeScript; Rust Workers follow [`ct-rust-wasm-patterns`](rust-wasm-patterns.md) for code, and the configuration, secret, environment and Access rules apply to them unchanged.

## What the skill covers

| Topic | Rules |
|---|---|
| Configuration | `wrangler.jsonc` for new projects, a pinned `compatibility_date` bumped on purpose, `nodejs_compat` only when a dependency needs Node built-ins |
| Entry point | `export default { fetch(request, env, ctx) { … } } satisfies ExportedHandler<Env>`; with Hono, `new Hono<{ Bindings: Env; Variables: … }>()`, `app.onError`, `c.set`/`c.get` |
| Generated types | `wrangler types` writes `worker-configuration.d.ts`; never write `Env` by hand; commit the file and run `wrangler types --check` in CI |
| Secrets | `wrangler secret put` per environment (it deploys a new version at once), `.dev.vars` or `.env` locally (not both; both gitignored), never in `vars`, required names under `secrets.required` |
| Environments | `env.<name>` blocks declare their own bindings, `vars` and `secrets.required` (nothing is inherited); deploy with `--env` |
| Cloudflare Access | `ctx.access` (with an `aud` check, and the same value in `access.dev.aud`) when Access fronts the Worker directly, otherwise verify `Cf-Access-Jwt-Assertion` against the team's keys, issuer and the application's AUD tag; the AUD tag is not secret, so keep it in each environment's `vars`; service tokens for machines; Worker-level Access preferred (except for WebSockets); with hostname-based Access, `workers_dev: false` and `preview_urls: false` |
| Runtime | no shared module-level state, `ctx.waitUntil` for work after the response, no floating promises, plan limits checked before designing |
| Testing | `@cloudflare/vitest-plugin`, or `getPlatformProxy` for Node-based tests; `remoteBindings: false` so tests never reach the real account; import `URL` from `node:url` next to `fileURLToPath` |

`wrangler deploy`, `wrangler secret put` and `--remote` commands act on the real account: the skill runs them only when the user asks.

## When it is suggested

Prompts that mention `wrangler`, Hono, `workers.dev`, `compatibility_date`, "Cloudflare Workers" or "Cloudflare Access"; prompts about deploying a worker (not a web, service or shared worker) or adding a binding, a secret or an environment to one; Wrangler config files and `worker-configuration.d.ts`; code with `ExportedHandler`, `new Hono`, `Cf-Access-Jwt-Assertion`, `ctx.waitUntil` or `cloudflare:` imports. Bare "access", "binding" and "worker" do not trigger it.
