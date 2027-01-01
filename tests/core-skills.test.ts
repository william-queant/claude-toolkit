import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { generate } from "../src/generator.ts";

const SHIPPED = readdirSync(resolve(import.meta.dirname, "..", "core", "skills")).sort();

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "ct-core-skills-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const run = (excludeSkills?: string[]) =>
	generate(
		dir,
		{ stacks: [], packageManager: "bun", ...(excludeSkills && { excludeSkills }) },
		{ quiet: true, scaffold: false },
	);

/** The core skills named in each of the three places the generator writes them. */
function generated() {
	const claude = join(dir, ".claude");
	const readme = readFileSync(join(claude, "skills", "README.md"), "utf8");
	const rules = JSON.parse(readFileSync(join(claude, "hooks", "skill-rules.json"), "utf8"));
	return {
		folders: readdirSync(join(claude, "skills"))
			.filter((name) => name.startsWith("ct-"))
			.sort(),
		readme: [...readme.matchAll(/^\| (ct-[\w-]+) \|/gm)].map((match) => match[1]).sort(),
		rules: Object.keys(rules.skills).sort(),
	};
}

const everywhere = (names: string[]) => ({ folders: names, readme: names, rules: names });

test("every skill in core/skills is copied, listed and has a suggestion rule", async () => {
	await run();
	expect(generated()).toEqual(everywhere(SHIPPED));
});

test("excludeSkills leaves a core skill out of all three and keeps the others", async () => {
	await run(["ct-code-style"]);
	expect(generated()).toEqual(everywhere(SHIPPED.filter((name) => name !== "ct-code-style")));
});

test("excluding a skill removes the copy an earlier run made", async () => {
	await run();
	await run(["ct-code-style"]);
	expect(generated().folders).not.toContain("ct-code-style");
});

test("two runs with excludeSkills write the same output", async () => {
	const snapshot = () => ({
		readme: readFileSync(join(dir, ".claude", "skills", "README.md"), "utf8"),
		rules: readFileSync(join(dir, ".claude", "hooks", "skill-rules.json"), "utf8"),
		folders: generated().folders,
	});
	await run(["ct-code-style"]);
	const first = snapshot();
	await run(["ct-code-style"]);
	expect(snapshot()).toEqual(first);
});

describe("rules that ship with a core skill", () => {
	const rulesDir = () => join(dir, ".claude", "rules");

	test("each file in core/rules is named after a core skill and is copied", async () => {
		const shippedRules = readdirSync(resolve(import.meta.dirname, "..", "core", "rules")).sort();
		expect(shippedRules).toContain("ct-intent.md");
		for (const file of shippedRules) expect(SHIPPED).toContain(file.replace(/\.md$/, ""));
		await run();
		expect(readdirSync(rulesDir()).sort()).toEqual(shippedRules);
	});

	test("excluding the skill leaves its rule out and removes an earlier copy", async () => {
		await run();
		await run(["ct-intent"]);
		expect(existsSync(join(rulesDir(), "ct-intent.md"))).toBe(false);
	});

	test("the project's own rules are kept, even with a ct- name", async () => {
		await mkdir(rulesDir(), { recursive: true });
		const own = ["legal-pages.md", "ct-scans.md"];
		for (const file of own) await writeFile(join(rulesDir(), file), "mine\n");
		await run();
		await run(["ct-intent"]);
		for (const file of own) expect(readFileSync(join(rulesDir(), file), "utf8")).toBe("mine\n");
	});
});

test("an unchecked config may give excludeSkills as a string", async () => {
	await run("ct-code-style" as unknown as string[]);
	expect(generated()).toEqual(everywhere(SHIPPED.filter((name) => name !== "ct-code-style")));
});

test("a name in excludeSkills that is not a core skill is reported and ignored", async () => {
	const warn = spyOn(console, "warn").mockImplementation(() => {});
	try {
		await run(["code-style", "ct-code-style"]);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0]?.[0]).toContain('["code-style"]');
		expect(generated().folders).toEqual(SHIPPED.filter((name) => name !== "ct-code-style"));
	} finally {
		warn.mockRestore();
	}
});
