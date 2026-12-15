import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectStacks } from "../src/detect.ts";

const CLI = fileURLToPath(new URL("../bin/cli.ts", import.meta.url));

function cli(...args: string[]) {
	const r = Bun.spawnSync([process.execPath, CLI, ...args], { stdout: "pipe", stderr: "pipe" });
	return { exitCode: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString() };
}

async function withProject(files: Record<string, string>, body: (dir: string) => Promise<void>) {
	const dir = await mkdtemp(join(tmpdir(), "ct-first-run-"));
	try {
		for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
		await body(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** The scaffolded config imports claude-toolkit/config, which a temp project cannot resolve. */
async function configStacks(dir: string): Promise<string[]> {
	const text = await readFile(join(dir, "claude-toolkit.config.ts"), "utf-8");
	const list = /stacks:\s*\[([^\]]*)\]/.exec(text)?.[1] ?? "";
	return [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1] as string);
}

test("the first run counts the tsconfig it scaffolds, so the next run reports no drift", async () => {
	await withProject({ "package.json": '{ "name": "fresh", "private": true }' }, async (dir) => {
		const first = cli(dir);
		expect(first.exitCode).toBe(0);
		expect(first.stdout).toContain("Scaffolded tsconfig.json");
		const stacks = await configStacks(dir);
		expect(stacks).toEqual(["esnext"]);

		const plain = `export default { stacks: ${JSON.stringify(stacks)}, packageManager: "bun" };\n`;
		await writeFile(join(dir, "claude-toolkit.config.ts"), plain);
		const second = cli(dir);
		expect(second.exitCode).toBe(0);
		expect(second.stdout).not.toContain("drift");
		expect(detectStacks(dir).map((d) => d.name)).toEqual(stacks);
	});
});

test("an existing tsconfig that does not target ESNext adds no esnext stack", async () => {
	const tsconfig = '{ "compilerOptions": { "target": "ES2015" } }';
	await withProject(
		{ "package.json": '{ "name": "old", "private": true }', "tsconfig.json": tsconfig },
		async (dir) => {
			expect(cli(dir).exitCode).toBe(0);
			expect(await configStacks(dir)).toEqual([]);
		},
	);
});
