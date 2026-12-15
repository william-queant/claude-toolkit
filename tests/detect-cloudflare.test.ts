import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { detectStacks, stripJsonc } from "../src/detect.ts";

const BOM = String.fromCharCode(0xfeff);

async function cloudflareIn(files: Record<string, string>) {
	const dir = await mkdtemp(join(tmpdir(), "ct-detect-cf-"));
	try {
		for (const [rel, content] of Object.entries(files)) {
			const full = join(dir, rel);
			await mkdir(dirname(full), { recursive: true });
			await writeFile(full, content);
		}
		return detectStacks(dir).find((d) => d.name === "cloudflare");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

test("JSONC with comments, URLs and trailing commas lists its bindings", async () => {
	const jsonc = `{
  // the API worker
  "name": "api",
  "routes": [{ "pattern": "https://api.example.com/*" }],
  /* storage */
  "d1_databases": [{ "binding": "DB", "database_id": "x", },],
  "r2_buckets": [{ "binding": "FILES", "bucket_name": "files" }],
  "ai": { "binding": "AI" },
  "queues": { "producers": [{ "binding": "JOBS", "queue": "jobs" }] }, // trailing
}`;
	expect(await cloudflareIn({ "wrangler.jsonc": jsonc })).toStrictEqual({
		name: "cloudflare",
		reason: "found wrangler.jsonc (d1, r2, queues, ai)",
		bindings: ["d1", "r2", "queues", "ai"],
	});
});

test("TOML bindings count at the top level and in env blocks", async () => {
	const toml = [
		'name = "api"',
		'main = "src/index.ts"',
		"",
		"[[d1_databases]]",
		'binding = "DB"',
		'database_name = "api"',
		'database_id = "x"',
		"",
		"[env.production]",
		'name = "api-prod"',
		"",
		"[[env.production.kv_namespaces]]",
		'binding = "CACHE"',
		'id = "y"',
		"",
	].join("\n");
	expect(await cloudflareIn({ "wrangler.toml": toml })).toStrictEqual({
		name: "cloudflare",
		reason: "found wrangler.toml (d1, kv)",
		bindings: ["d1", "kv"],
	});
});

test("a monorepo with two workers lists both files and the union of bindings", async () => {
	expect(
		await cloudflareIn({
			"package.json": JSON.stringify({ name: "root", private: true, workspaces: ["apps/*"] }),
			"apps/api/package.json": JSON.stringify({ name: "api" }),
			"apps/api/wrangler.jsonc": JSON.stringify({
				name: "api",
				d1_databases: [{ binding: "DB" }],
				queues: { producers: [{ binding: "JOBS", queue: "jobs" }] },
			}),
			"apps/jobs/package.json": JSON.stringify({ name: "jobs" }),
			"apps/jobs/wrangler.jsonc": JSON.stringify({
				name: "jobs",
				queues: { consumers: [{ queue: "jobs" }] },
			}),
		}),
	).toStrictEqual({
		name: "cloudflare",
		reason: "found apps/api/wrangler.jsonc, apps/jobs/wrangler.jsonc (d1, queues)",
		bindings: ["d1", "queues"],
	});
});

test("a file that cannot be parsed still detects the stack, without bindings", async () => {
	expect(await cloudflareIn({ "wrangler.jsonc": "{ not json" })).toStrictEqual({
		name: "cloudflare",
		reason: "found wrangler.jsonc",
	});
});

test("a config without bindings keeps the plain reason", async () => {
	const jsonc = '{ "name": "site", "kv_namespaces": [], "vars": { "MODE": "static" } }';
	expect(await cloudflareIn({ "wrangler.jsonc": jsonc })).toStrictEqual({
		name: "cloudflare",
		reason: "found wrangler.jsonc",
	});
});

test("stripJsonc keeps comment markers and escaped quotes inside strings", () => {
	const text = '{ "a": "say \\"hi\\" // not a comment", "b": "/* nor this */", }';
	expect(JSON.parse(stripJsonc(text))).toEqual({
		a: 'say "hi" // not a comment',
		b: "/* nor this */",
	});
});

test("stripJsonc keeps a comma that a comment merely mentions a closing bracket after", () => {
	const text = '{ "a": [1, // see [docs]\n 2], "b": 1, /* x */ "c": 2 /* y */ }';
	expect(JSON.parse(stripJsonc(text))).toEqual({ a: [1, 2], b: 1, c: 2 });
});

test("stripJsonc handles a BOM and CRLF line endings", () => {
	const text = `${BOM}{\r\n  // note\r\n  "a": 1,\r\n  "b": [2,],\r\n}\r\n`;
	expect(JSON.parse(stripJsonc(text))).toEqual({ a: 1, b: [2] });
});

test("an unterminated comment runs to the end of the text", () => {
	expect(JSON.parse(stripJsonc('{ "a": 1 } /* never closed'))).toEqual({ a: 1 });
});

test("a BOM does not hide the bindings of a JSONC file", async () => {
	expect(await cloudflareIn({ "wrangler.jsonc": `${BOM}{ "ai": { "binding": "AI" } }` })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.jsonc (ai)",
		bindings: ["ai"],
	});
});

test("a workspace path spelled two ways lists its config once", async () => {
	expect(
		await cloudflareIn({
			"package.json": JSON.stringify({ workspaces: ["apps/api", "./apps/api/", "apps/*"] }),
			"apps/api/package.json": "{}",
			"apps/api/wrangler.json": '{ "kv_namespaces": [{ "binding": "K" }] }',
		}),
	).toEqual({
		name: "cloudflare",
		reason: "found apps/api/wrangler.json (kv)",
		bindings: ["kv"],
	});
});

test("stripJsonc stays linear on inputs that would make a lookahead rescan", () => {
	const started = performance.now();
	stripJsonc(",/*".repeat(30_000));
	stripJsonc(`"${'\\"'.repeat(30_000)}`);
	stripJsonc("/* ".repeat(30_000));
	expect(performance.now() - started).toBeLessThan(1_000);
});
