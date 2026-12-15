import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generate } from "../src/generator.ts";

const require = createRequire(import.meta.url);
const { evaluate } = require("../core/hooks/skill-eval.cjs");

let dir = "";
beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), "ct-cloudflare-"));
	await generate(
		dir,
		{ stacks: ["cloudflare"], packageManager: "bun" },
		{ quiet: true, scaffold: false },
	);
});
afterAll(async () => {
	await rm(dir, { recursive: true, force: true });
});

const skillsDir = () => join(dir, ".claude", "skills");
const readSkill = (name: string) => readFile(join(skillsDir(), name, "SKILL.md"), "utf8");
const rules = async () =>
	JSON.parse(await readFile(join(dir, ".claude", "hooks", "skill-rules.json"), "utf8"));

/** Skills the hook suggests for `prompt`, leaving out the "Related:" ones. */
async function suggested(prompt: string): Promise<string[]> {
	const line: string = evaluate(prompt, { rules: await rules(), skillsDir: skillsDir() });
	const [ranked = ""] = line.split("Related:");
	return [...ranked.matchAll(/ct-[a-z0-9-]+/g)].map((m) => m[0]);
}

describe("ct-cloudflare-workers", () => {
	test("ships with the cloudflare stack, with its rules and mappings", async () => {
		expect(await readSkill("ct-cloudflare-workers")).toStartWith(
			"---\nname: ct-cloudflare-workers\n",
		);
		const r = await rules();
		expect(r.skills["ct-cloudflare-workers"].relatedSkills).toContain("ct-cloudflare-d1-kv");
		expect(r.skills["ct-cloudflare-d1-kv"].relatedSkills).toContain("ct-cloudflare-workers");
		for (const file of ["wrangler.jsonc", "wrangler.json", "wrangler.toml"]) {
			expect(r.directoryMappings[file]).toBe("ct-cloudflare-workers");
		}
		expect(r.skills["ct-cloudflare-d1-kv"].triggers.pathPatterns).not.toContain("**/wrangler.toml");
	});

	test.each([
		"deploy the worker to production",
		"add a D1 binding for the jobs database",
		"put a new wrangler secret for staging",
		"edit apps/api/wrangler.jsonc",
		"set up a Hono router",
		"fix worker-configuration.d.ts",
		"bump the compatibility_date",
		"what does workers.dev do here",
		"set up cloudflare access for the api",
		"ship the new worker",
		"deploy with wrangler",
		"why does import { env } from 'cloudflare:workers' fail",
	])("%p suggests it", async (prompt) => {
		expect(await suggested(prompt)).toContain("ct-cloudflare-workers");
	});

	test.each([
		"refresh the access token",
		"move image decoding into a web worker",
		"add a data binding to the form",
		"deploy the web worker change",
		"publish the service worker for offline caching",
		"deploy the service-worker",
	])("%p does not suggest it", async (prompt) => {
		expect(await suggested(prompt)).not.toContain("ct-cloudflare-workers");
	});
});

describe("ct-cloudflare-d1-kv", () => {
	test("covers TypeScript, Drizzle and one timestamp representation", async () => {
		const skill = await readSkill("ct-cloudflare-d1-kv");
		for (const text of [
			"env.DB.prepare(",
			"drizzle-orm/d1",
			'mode: "timestamp_ms"',
			"ON CONFLICT",
			"No schema changes, nothing to migrate",
			"No migrations to apply",
			"getPlatformProxy",
			"remoteBindings: false",
			"migrations_pattern",
		]) {
			expect([text, skill.includes(text)]).toEqual([text, true]);
		}
		expect(skill).not.toContain("`TEXT` for timestamps in ISO 8601");
		expect(skill).not.toContain("# wrangler.toml");
	});

	test.each([
		"run drizzle-kit generate",
		"open drizzle.config.ts",
		'sqliteTable("users", {})',
		'db.prepare("SELECT 1")',
		"rename the email column in the drizzle schema",
		"update the drizzle schema",
		"set up drizzle for the worker",
		"apply migrations to production",
		"cache the user profile in KV",
		"store the session in kv",
		"cache the response in the Cache API",
		"cache the page with caches.default",
		"use the Cache API for the homepage",
		"why is caches.default not returning my response",
	])("%p suggests it", async (prompt) => {
		expect(await suggested(prompt)).toContain("ct-cloudflare-d1-kv");
	});

	test.each([
		"deploy with wrangler",
		"deploy the cloudflare worker with wrangler",
		"fetch the user data from the api",
		"store the api key in a secret",
	])("%p does not suggest it", async (prompt) => {
		expect(await suggested(prompt)).not.toContain("ct-cloudflare-d1-kv");
	});
});

test("the skills index lists each cloudflare skill with its own description", async () => {
	const readme = await readFile(join(skillsDir(), "README.md"), "utf8");
	const { skills } = await rules();
	for (const name of ["ct-cloudflare-workers", "ct-cloudflare-d1-kv"]) {
		expect(readme).toContain(`| ${name} | cloudflare | ${skills[name].description} |`);
	}
	expect(readme).not.toContain("| ct-cloudflare-d1-kv | ct-cloudflare-d1-kv |");
});
