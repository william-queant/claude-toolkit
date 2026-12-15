import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_HOOKS, isAllowedHookCommand } from "../src/hook-commands.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

test("the default formatter is Biome's check with safe fixes, matching the scaffolded biome.json", () => {
	expect(DEFAULT_HOOKS).toEqual({
		formatter: "bun run biome check --write --no-errors-on-unmatched",
		testRunner: "bun run vitest run",
		typeCheck: "bun run tsc --noEmit",
	});
	for (const command of Object.values(DEFAULT_HOOKS)) {
		expect(isAllowedHookCommand(command)).toBe(true);
	}
});

test("the config template says when typeCheck runs", async () => {
	const template = await readFile(fromRoot("templates/claude-toolkit.config.ts"), "utf8");
	expect(template).toContain(
		'typeCheck: "bun run tsc --noEmit", // runs after edits only with typeCheckOnEdit: true',
	);
});

test("the Biome template leaves Markdown alone, and this repo inherits that", async () => {
	const base = JSON.parse(await readFile(fromRoot("templates/configs/biome.base.json"), "utf8"));
	expect(base.files.includes).toEqual(["**", "!**/*.md"]);
	const repo = JSON.parse(await readFile(fromRoot("biome.json"), "utf8"));
	expect(repo.extends).toEqual(["./templates/configs/biome.base.json"]);
	expect(repo.markdown).toBeUndefined();
});

test("the Biome template sets neither recommended nor preset, so it loads on Biome 2.0 to 2.4 and prints no deprecation notice", async () => {
	const base = JSON.parse(await readFile(fromRoot("templates/configs/biome.base.json"), "utf8"));
	expect(base.linter.rules).not.toHaveProperty("recommended");
	expect(base.linter.rules).not.toHaveProperty("preset");
});

test("the config template and the defineConfig example use the same defaults", async () => {
	const template = await readFile(fromRoot("templates/claude-toolkit.config.ts"), "utf8");
	for (const [key, value] of Object.entries(DEFAULT_HOOKS)) {
		expect(template).toContain(`${key}: "${value}",`);
	}
	expect(template).not.toContain("prettier");
	expect(await readFile(fromRoot("src/index.ts"), "utf8")).not.toContain("prettier");
});

test("a first run generates the format and test hooks only", async () => {
	const dir = await mkdtemp(join(tmpdir(), "ct-defaults-"));
	try {
		await writeFile(join(dir, "package.json"), '{ "name": "consumer", "private": true }\n');
		const r = Bun.spawnSync([process.execPath, fromRoot("bin/cli.ts"), dir, "--quiet"], {
			stdout: "pipe",
			stderr: "pipe",
		});
		expect(r.exitCode).toBe(0);
		const settings = JSON.parse(await readFile(join(dir, ".claude", "settings.json"), "utf8"));
		const ids = settings.hooks.PostToolUse.map(
			(group: { hooks: Array<{ command: string }> }) => group.hooks[0]?.command.split("\n", 1)[0],
		);
		expect(ids).toEqual(["# claude-toolkit:format", "# claude-toolkit:test"]);
		expect(settings.hooks.PostToolUse[0].hooks[0].command).toContain("has-tool biome");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
