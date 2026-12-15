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
	const jsonc = `{
		"name": "site",
		"kv_namespaces": [],
		"queues": { "producers": [], "consumers": [] },
		"durable_objects": { "bindings": [] },
		"vars": { "MODE": "static" }
	}`;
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
	stripJsonc(`"${'\\"'.repeat(30_000)}\\`);
	expect(performance.now() - started).toBeLessThan(1_000);
});

test("only the config file Wrangler itself reads counts in a directory", async () => {
	const found = await cloudflareIn({
		"wrangler.toml": '[[d1_databases]]\nbinding = "DB"\n',
		"wrangler.jsonc": '{ "kv_namespaces": [{ "binding": "K" }] }',
	});
	expect(found).toEqual({
		name: "cloudflare",
		reason: "found wrangler.jsonc (kv)",
		bindings: ["kv"],
	});
	expect(
		await cloudflareIn({
			"wrangler.json": '{ "ai": { "binding": "AI" } }',
			"wrangler.jsonc": '{ "kv_namespaces": [{ "binding": "K" }] }',
		}),
	).toEqual({ name: "cloudflare", reason: "found wrangler.json (ai)", bindings: ["ai"] });
});

test("previews blocks, top level and per env, declare bindings", async () => {
	const jsonc = JSON.stringify({
		previews: { r2_buckets: [{ binding: "FILES" }] },
		env: { staging: { previews: { d1_databases: [{ binding: "DB" }] } } },
	});
	expect(await cloudflareIn({ "wrangler.json": jsonc })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json (d1, r2)",
		bindings: ["d1", "r2"],
	});
});

test("exports entries declare Durable Objects and Workflows, unless deleted", async () => {
	const jsonc = JSON.stringify({
		exports: {
			Counter: { type: "durable-object", storage: "sqlite" },
			Old: { type: "durable-object", state: "deleted" },
			Entry: { type: "worker" },
			Flow: { type: "workflow", name: "flow" },
		},
	});
	expect(await cloudflareIn({ "wrangler.json": jsonc })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json (workflows, durable-objects)",
		bindings: ["workflows", "durable-objects"],
	});
	const retired = JSON.stringify({
		exports: { Old: { type: "durable-object", state: "deleted" }, Entry: { type: "worker" } },
	});
	expect(await cloudflareIn({ "wrangler.json": retired })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json",
	});
});

const workerFiles = {
	"apps/api/package.json": "{}",
	"apps/api/wrangler.json": '{ "kv_namespaces": [{ "binding": "K" }] }',
};

test("workspace paths spelled differently are one directory", async () => {
	expect(
		await cloudflareIn({
			"package.json": JSON.stringify({
				workspaces: ["././apps/api", "apps/api/", "apps/x/../api"],
			}),
			...workerFiles,
		}),
	).toEqual({ name: "cloudflare", reason: "found apps/api/wrangler.json (kv)", bindings: ["kv"] });
});

test("an empty or root workspace entry names the root once", async () => {
	expect(
		await cloudflareIn({
			"package.json": JSON.stringify({ workspaces: ["", "/", "."] }),
			"wrangler.json": '{ "ai": { "binding": "AI" } }',
		}),
	).toEqual({ name: "cloudflare", reason: "found wrangler.json (ai)", bindings: ["ai"] });
});

test("detection survives a missing workspace directory and odd entries", async () => {
	const found = await cloudflareIn({
		"package.json": JSON.stringify({
			workspaces: ["packages/missing", 42, null, { a: 1 }, "apps/api"],
			devDependencies: { vite: "^5" },
			dependencies: "x",
			engines: { node: 20 },
		}),
		src: "not a directory",
		proto: "not a directory",
		bin: "",
		scripts: "",
		"exports.json": "",
		...workerFiles,
	});
	expect(found).toEqual({
		name: "cloudflare",
		reason: "found apps/api/wrangler.json (kv)",
		bindings: ["kv"],
	});
	for (const workspaces of ["packages/*", 7, { packages: "apps/api" }, { packages: [3] }]) {
		expect(
			await cloudflareIn({ "package.json": JSON.stringify({ workspaces }), "wrangler.json": "{}" }),
		).toEqual({ name: "cloudflare", reason: "found wrangler.json" });
	}
});

test("a malformed package.json or exports type never stops detection", async () => {
	for (const pkg of ['"x"', "null", "[1]", '{ "dependencies": 3, "devDependencies": [] }']) {
		expect(await cloudflareIn({ "package.json": pkg, "wrangler.json": "{}" })).toEqual({
			name: "cloudflare",
			reason: "found wrangler.json",
		});
	}
	const odd = JSON.stringify({
		exports: { A: { type: { toString: 1 } }, B: { type: ["workflow"] } },
	});
	expect(await cloudflareIn({ "wrangler.json": odd })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json",
	});
});

test("an export expecting a transfer is live; renamed and transferred ones are not", async () => {
	const live = JSON.stringify({
		exports: { A: { type: "durable-object", state: "expecting-transfer", storage: "sqlite" } },
	});
	expect(await cloudflareIn({ "wrangler.json": live })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json (durable-objects)",
		bindings: ["durable-objects"],
	});
	const gone = JSON.stringify({
		exports: {
			A: { type: "durable-object", state: "renamed", renamed_to: "B" },
			C: { type: "durable-object", state: "transferred", transferred_to: "other" },
		},
	});
	expect(await cloudflareIn({ "wrangler.json": gone })).toEqual({
		name: "cloudflare",
		reason: "found wrangler.json",
	});
});

test("a directory named like a Wrangler config does not hide the real one", async () => {
	expect(
		await cloudflareIn({
			"wrangler.json/keep": "",
			"wrangler.toml": '[[d1_databases]]\nbinding = "DB"\n',
		}),
	).toEqual({ name: "cloudflare", reason: "found wrangler.toml (d1)", bindings: ["d1"] });
});

test("a workspace glob never reads a Wrangler config inside node_modules", async () => {
	expect(
		await cloudflareIn({
			"package.json": JSON.stringify({ workspaces: ["apps/**"] }),
			...workerFiles,
			"apps/api/node_modules/dep/package.json": "{}",
			"apps/api/node_modules/dep/wrangler.toml": '[[d1_databases]]\nbinding = "DB"\n',
		}),
	).toEqual({ name: "cloudflare", reason: "found apps/api/wrangler.json (kv)", bindings: ["kv"] });
});
