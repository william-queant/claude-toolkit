import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import * as configEntry from "../src/config.ts";
import * as mainEntry from "../src/index.ts";

const fromRoot = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const read = (path: string) => readFile(fromRoot(path), "utf8");
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
const NEW_IMPORT = 'import { defineConfig } from "claude-toolkit/config";';

test("package.json exports claude-toolkit/config from src/config.ts", async () => {
	const pkg = JSON.parse(await read("package.json"));
	expect(pkg.exports["./config"]).toEqual({ types: "./src/config.ts", import: "./src/config.ts" });
});

test("src/config.ts imports nothing but types from ./types", async () => {
	const code = withoutComments(await read("src/config.ts"));
	const specifiers = [...code.matchAll(/\bfrom\s+"([^"]+)"/g)].map((m) => m[1]);
	expect(specifiers.length).toBeGreaterThan(0);
	expect(new Set(specifiers)).toEqual(new Set(["./types.js"]));
	expect(code).not.toMatch(/\bimport\s+(?!type\b)|\bimport\(|\bexport\s+(?!type\b|function\b)/);
});

test("src/types.ts imports nothing", async () => {
	expect(withoutComments(await read("src/types.ts"))).not.toMatch(/\bimport\b|\bfrom\s+"/);
});

test("the main entry re-exports the same defineConfig", () => {
	expect(mainEntry.defineConfig).toBe(configEntry.defineConfig);
});

test("new configs import defineConfig from claude-toolkit/config", async () => {
	expect((await read("templates/claude-toolkit.config.ts")).startsWith(`${NEW_IMPORT}\n`)).toBe(
		true,
	);
	const cli = await read("bin/cli.ts");
	expect(cli).toContain(NEW_IMPORT);
	expect(cli).not.toContain('from "claude-toolkit";');
	expect(await read("README.md")).toContain(NEW_IMPORT);
});
