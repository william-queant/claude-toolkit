import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "../src/generator.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const BIOME = fromRoot("node_modules/@biomejs/biome/bin/biome");

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function scaffold(files: Record<string, string> = {}): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "ct-biome-"));
	dirs.push(dir);
	for (const [path, content] of Object.entries(files)) {
		await mkdir(join(dir, path, ".."), { recursive: true });
		await writeFile(join(dir, path), content);
	}
	await generate(dir, { stacks: [], packageManager: "bun" }, { quiet: true });
	return dir;
}

const biomeJson = (dir: string) => readFile(join(dir, "biome.json"), "utf8");
const template = () => readFile(fromRoot("templates/configs/biome.base.json"), "utf8");

test("with no ignore file, biome.json turns off useIgnoreFile and Biome runs", async () => {
	const dir = await scaffold({ "x.ts": "export const x = 1\n" });
	const scaffolded = await biomeJson(dir);
	expect(JSON.parse(scaffolded).vcs).toEqual({
		enabled: true,
		clientKind: "git",
		useIgnoreFile: false,
	});
	const r = Bun.spawnSync(
		["node", BIOME, "check", "--write", "--no-errors-on-unmatched", "x.ts", "biome.json"],
		{ cwd: dir, stdout: "pipe", stderr: "pipe" },
	);
	expect(r.exitCode).toBe(0);
	expect(r.stderr.toString()).not.toContain("configuration");
	expect(await readFile(join(dir, "x.ts"), "utf8")).toBe("export const x = 1;\n");
	expect(await biomeJson(dir)).toBe(scaffolded);
});

test("an empty .gitignore counts as none, as it does for Biome", async () => {
	const dir = await scaffold({ ".gitignore": "" });
	expect(JSON.parse(await biomeJson(dir)).vcs.useIgnoreFile).toBe(false);
});

test.each([".gitignore", ".ignore", ".git/info/exclude"])(
	"a non-empty %s keeps the template as is",
	async (file) => {
		const dir = await scaffold({ [file]: "dist\n" });
		expect(await biomeJson(dir)).toBe(await template());
	},
);

test("an existing biome.json is never changed", async () => {
	const dir = await scaffold({ "biome.json": '{ "vcs": { "useIgnoreFile": true } }\n' });
	expect(await biomeJson(dir)).toBe('{ "vcs": { "useIgnoreFile": true } }\n');
});
