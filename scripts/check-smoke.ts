#!/usr/bin/env bun
/**
 * Install smoke test. Packs the package, installs the tarball into a fresh consumer, adds the
 * shipped config template, type-checks it under strict settings with no @types package, and
 * checks that `claude-toolkit refresh` generates .claude/ once and then takes the fast path.
 *
 *   bun run check:smoke
 *
 * Dev-only: scripts/ is not in package.json "files", so this file never ships.
 */
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** [moduleResolution, module] pairs a consumer config is likely to be checked under. */
const MODULE_MODES = [
	["bundler", "ESNext"],
	["node16", "node16"],
	["nodenext", "nodenext"],
] as const;

/** The strictest settings a consumer is likely to use, with no @types package to lean on. */
const strictTsconfig = (moduleResolution: string, module: string) => ({
	compilerOptions: {
		target: "ESNext",
		module,
		moduleResolution,
		strict: true,
		types: [],
		noUncheckedIndexedAccess: true,
		exactOptionalPropertyTypes: true,
		verbatimModuleSyntax: true,
		noEmit: true,
	},
	include: ["claude-toolkit.config.ts"],
});

const RUN_TIMEOUT_MS = 120_000;

/** Run a command; throw with its output when it fails. Returns stdout. */
function run(cmd: string[], cwd: string): string {
	const r = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe", timeout: RUN_TIMEOUT_MS });
	if (r.exitCode !== 0) {
		throw new Error(`${cmd.join(" ")} exited ${r.exitCode}\n${r.stdout}\n${r.stderr}`);
	}
	return r.stdout.toString();
}

/** Throws instead of exiting so the finally block removes the temp directory. */
function fail(message: string): never {
	throw new Error(message);
}

const root = join(import.meta.dirname, "..");
const tsc = Bun.which("tsc", { PATH: join(root, "node_modules", ".bin") });
if (!tsc) {
	console.error("check:smoke: node_modules/.bin/tsc is missing: run bun install");
	process.exit(1);
}
const work = mkdtempSync(join(tmpdir(), "ct-smoke-"));
try {
	// npm 10 runs "prepare" despite --ignore-scripts; skip anything it printed before the JSON.
	const packOut = run(
		["npm", "pack", "--json", "--ignore-scripts", "--pack-destination", work],
		root,
	);
	const [packed] = JSON.parse(packOut.slice(packOut.indexOf("["))) as Array<{
		filename: string;
		version: string;
	}>;
	if (!packed) fail("npm pack produced no tarball");
	const tarball = join(work, packed.filename);

	const consumer = join(work, "consumer");
	mkdirSync(consumer);
	writeFileSync(
		join(consumer, "package.json"),
		'{ "name": "ct-smoke", "private": true, "type": "module" }\n',
	);
	run([process.execPath, "add", "-d", tarball], consumer);

	const template = join(
		consumer,
		"node_modules",
		"claude-toolkit",
		"templates",
		"claude-toolkit.config.ts",
	);
	if (!existsSync(template)) fail("the package does not ship templates/claude-toolkit.config.ts");
	copyFileSync(template, join(consumer, "claude-toolkit.config.ts"));
	for (const [moduleResolution, module] of MODULE_MODES) {
		const tsconfig = join(consumer, "tsconfig.json");
		writeFileSync(
			tsconfig,
			`${JSON.stringify(strictTsconfig(moduleResolution, module), null, 2)}\n`,
		);
		try {
			run([tsc, "-p", tsconfig], consumer);
		} catch (err) {
			fail(
				`the config template does not type-check under strict settings with moduleResolution ${moduleResolution}:\n${(err as Error).message}`,
			);
		}
	}

	const bin = Bun.which("claude-toolkit", { PATH: join(consumer, "node_modules", ".bin") });
	if (!bin) fail("node_modules/.bin/claude-toolkit was not installed");

	const first = run([bin, "refresh"], consumer);
	const marker = join(consumer, ".claude", ".toolkit-version");
	if (!existsSync(marker)) fail(`refresh did not generate .claude/ (output: ${first.trim()})`);
	const recorded = readFileSync(marker, "utf-8").trim();
	if (recorded !== packed.version) fail(`marker is ${recorded}, expected ${packed.version}`);
	if (!first.includes("Regenerated .claude/")) fail(`unexpected first-run output: ${first}`);

	const second = run([bin, "refresh"], consumer);
	if (second.trim() !== "") fail(`second refresh did not take the fast path: ${second}`);

	console.log(`check:smoke OK: ${packed.filename} installs, type-checks and refreshes`);
} catch (err) {
	console.error(`check:smoke: ${(err as Error).message}`);
	process.exitCode = 1;
} finally {
	rmSync(work, { recursive: true, force: true });
}
