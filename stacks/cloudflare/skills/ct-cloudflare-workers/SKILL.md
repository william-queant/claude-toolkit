---
name: ct-cloudflare-workers
description: Cloudflare Workers with Wrangler -- configuration, entry point, generated types, secrets, environments, Cloudflare Access, runtime rules and tests. Use when writing or configuring a Worker, adding a binding, a secret or an environment, or deploying with wrangler, protecting it with Cloudflare Access, or routing with Hono
---

# Cloudflare Workers

> _Verified against the Cloudflare Workers, Wrangler and Hono docs (2026-12)._

TypeScript first. Rust Workers (workers-rs) follow `ct-rust-wasm-patterns` for code; the configuration, binding, secret, environment and Access sections below apply to them unchanged.

## Configuration

New projects use `wrangler.jsonc`. `wrangler.toml` still works; keep one format per Worker.

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "api",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"], // only if a dependency needs Node built-ins
  "d1_databases": [{ "binding": "DB", "database_name": "api", "database_id": "<id>" }],
  "kv_namespaces": [{ "binding": "CACHE", "id": "<id>" }]
}
```

- Pin `compatibility_date` and bump it on purpose, after reading the compatibility flags changelog: a new date can change runtime behaviour.
- Add `nodejs_compat` only when the code or a dependency imports Node built-ins (`node:crypto`, `node:buffer`, ...).
- A binding is a typed handle on `env` (`env.DB`, `env.CACHE`). Never hard-code resource IDs or URLs in code.

## Entry point

```typescript
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok");
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
```

`satisfies ExportedHandler<Env>` types `request`, `env` and `ctx` without widening the export.

### With Hono

Hono is one common router, not a requirement. Examples follow Hono 5.

```typescript
import { Hono } from "hono";

type Variables = { userId: string };

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("/api/*", async (c, next) => {
  c.set("userId", await authenticate(c.req.raw, c.env));
  await next();
});

app.get("/api/me", (c) => c.json({ id: c.get("userId") }));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Internal error" }, 500);
});

export default app;
```

- Per-request values go through `c.set` and `c.get`, typed by `Variables`, never through module-level variables.
- `app.onError` is the one place that turns unexpected errors into a response. Never send `err.message` to the client.

## Generated types

`wrangler types` writes `worker-configuration.d.ts`: `Env` from the config's bindings and variables, plus the runtime types for the compatibility date and flags.

- Never write `Env` by hand.
- Rerun `wrangler types` after every binding, variable or compatibility change.
- Run it only once the file named by `main` exists. Otherwise the generated types lack `GlobalProps.mainModule`.
- Commit `worker-configuration.d.ts` and run `wrangler types --check` in CI, so a config change without regenerated types fails the build.

## Secrets

```bash
wrangler secret put STRIPE_KEY                 # prompts for the value (never pass it on the command line); deploys a new version at once
wrangler secret put STRIPE_KEY --env staging   # each environment has its own secrets
```

- Local values go in `.dev.vars` or `.env` (not both: when `.dev.vars` exists Wrangler ignores `.env`), one `NAME=value` per line. Gitignore `.dev.vars*` and `.env*`.
- Never put a secret in `vars`: `vars` are plain text in the config and in the dashboard.
- Declare required secret names under `secrets.required`, so the generated `Env` includes them without depending on a local `.dev.vars`:

```jsonc
{ "secrets": { "required": ["STRIPE_KEY"] } }
```

## Environments

```jsonc
{
  "name": "api",
  "d1_databases": [{ "binding": "DB", "database_name": "api-dev", "database_id": "<dev-id>" }],
  "env": {
    "production": {
      "d1_databases": [{ "binding": "DB", "database_name": "api", "database_id": "<prod-id>" }],
      "vars": { "LOG_LEVEL": "warn" }
    }
  }
}
```

- Bindings, `vars` and `secrets` are not inherited from the top level: each `env.<name>` block declares its own D1, KV, R2, queue and other bindings, and its own `secrets.required`.
- Deploy an environment with `wrangler deploy --env production`. Without `--env` (or `CLOUDFLARE_ENV`), Wrangler deploys the top-level Worker.
- `wrangler deploy`, `wrangler secret put` and every `--remote` command act on the real account: run them only when the user asks.

## Cloudflare Access (when used)

Access puts a login in front of a hostname and forwards each allowed request with a signed JWT in the `Cf-Access-Jwt-Assertion` header. The header's presence proves nothing: check `ctx.access` or verify the JWT.

```typescript
import { createRemoteJWKSet, jwtVerify } from "jose";

const TEAM = "https://<team>.cloudflareaccess.com";
const JWKS = createRemoteJWKSet(new URL(`${TEAM}/cdn-cgi/access/certs`));

async function verifyAccess(request: Request, env: Env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new Error("missing Access token");
  const { payload } = await jwtVerify(token, JWKS, { issuer: TEAM, audience: env.ACCESS_AUD });
  return payload;
}
```

- `audience` is the Access application's AUD tag. A check of the signature alone accepts tokens minted for any application of the team. It is not secret: keep `ACCESS_AUD` in each environment's `vars`.
- Machine callers use service tokens (`CF-Access-Client-Id` and `CF-Access-Client-Secret` headers). The Worker still verifies the JWT that Access forwards.
- When Access fronts the Worker directly, prefer `ctx.access`: it is `undefined` unless Access authenticated the request. Also reject when `ctx.access?.aud !== env.ACCESS_AUD`, so only the expected Access application admits the request. `ctx.access` is not passed through Service Bindings or RPC, nor to a Worker behind Static Assets: verify the JWT there. Locally, set `"access": { "dev": { "aud": "<aud>" } }` in the Wrangler config, with the same value as `ACCESS_AUD`.
- Prefer Worker-level Access (an Access application with a `worker` destination): it covers routes, Custom Domains, `workers.dev` and preview URLs. It rejects WebSocket upgrades with a 403; use hostname-based Access for those.
- Hostname-based Access protects only that hostname. `workers.dev` and preview URLs bypass it, so turn both off for a Worker protected that way:

```jsonc
{ "workers_dev": false, "preview_urls": false }
```

## Runtime rules

- No mutable module-level state shared between requests. An isolate serves many requests, so a module-level cache or "current user" leaks across them.
- Work after the response goes in `ctx.waitUntil(promise)`. Long or retriable work goes on a queue.
- No floating promises: every promise is awaited, returned, or handed to `ctx.waitUntil`.
- Know the per-request limits on subrequests, CPU time, memory and request body size, and check the current numbers for the account's plan before designing around them.
- Use Web APIs first (`fetch`, `Request`, `Response`, `crypto.subtle`, `URL`). Reach for `nodejs_compat` only when a dependency needs it.

## Testing

- `@cloudflare/vitest-plugin` runs Vitest inside workerd, with the bindings from the Wrangler config. Prefer it for code that touches bindings.
- For Node-based tests, `getPlatformProxy` from `wrangler` gives local bindings:

```typescript
import { getPlatformProxy } from "wrangler";

const { env, dispose } = await getPlatformProxy<Env>({ configPath: "wrangler.jsonc", persist: false, remoteBindings: false });
// run the code under test with env, then:
await dispose();
```

- Pass `remoteBindings: false` in tests so no binding reaches the real account: `getPlatformProxy` and the plugin's `cloudflareTest()` both default it to `true`.

- A test file that mixes Workers types with Node's `fileURLToPath` must import `URL` from `node:url`: the Workers `URL` type does not satisfy Node's signature.

## Anti-Patterns

1. **Hand-written `Env`** -- it drifts from the config; run `wrangler types`.
2. **Secrets in `vars` or in code** -- use `wrangler secret put` and `.dev.vars` or `.env`.
3. **Assuming environments inherit bindings** -- declare them in every `env.<name>` block.
4. **Trusting the Access header without verifying it** -- verify signature, issuer and audience.
5. **`workers.dev` or preview URLs left on behind hostname-based Access** -- they bypass it.
6. **Module-level mutable state** -- it leaks between requests.
7. **Unawaited promises** -- the work is dropped when the response ends.
8. **Deploying or writing remote resources unasked** -- `deploy`, `secret put` and `--remote` only on the user's request.

## See Also

- `ct-cloudflare-d1-kv` -- D1, KV and Hyperdrive from a Worker.
- `ct-rust-wasm-patterns` -- Workers written in Rust.
