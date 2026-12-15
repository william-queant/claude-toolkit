import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import type { StackName } from "./types.js";

/** Result of detecting a stack in a project */
export interface DetectedStack {
	name: StackName;
	reason: string;
	/** Binding kinds declared in the stack's config files (cloudflare only), in BINDING_KINDS order. */
	bindings?: string[];
}

interface PackageJson {
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	workspaces?: string[] | { packages?: string[] };
	type?: string;
	engines?: { node?: string };
}

/** A directory to inspect for stack markers, with its project-relative label */
interface ScanRoot {
	/** Absolute path */
	dir: string;
	/** Project-relative path ("." for the project root) */
	rel: string;
}

/** Pre-resolved view of the project: every package and directory worth scanning */
interface DetectContext {
	projectDir: string;
	/** Package.json files found at the root and across workspaces/subdirs */
	packages: { rel: string; pkg: PackageJson }[];
	/** Directories to check for marker files (root + subdirs + workspace packages) */
	scanRoots: ScanRoot[];
}

interface StackDetector {
	name: StackName;
	detect: (ctx: DetectContext) => DetectedStack | null;
}

/** Directories never worth scanning into */
const IGNORE_DIRS = new Set([
	"node_modules",
	"dist",
	"build",
	"out",
	"target",
	"coverage",
	".git",
	".wrangler",
	".next",
	".cache",
	".vercel",
	".turbo",
	"playwright-report",
	"test-results",
]);

/** Node major version at/above which modern ESNext runtime features are assumed available. */
const MIN_MODERN_NODE_MAJOR = 20;

function readPackageJson(dir: string): PackageJson | null {
	const pkgPath = join(dir, "package.json");
	if (!existsSync(pkgPath)) return null;
	try {
		const parsed: unknown = JSON.parse(readFileSync(pkgPath, "utf-8"));
		return isRecord(parsed) ? (parsed as PackageJson) : null;
	} catch {
		return null;
	}
}

/** Immediate, non-ignored subdirectory names of a directory */
function listSubdirs(dir: string): string[] {
	try {
		return readdirSync(dir, { withFileTypes: true })
			.filter((e) => e.isDirectory() && !IGNORE_DIRS.has(e.name) && !e.name.startsWith("."))
			.map((e) => e.name);
	} catch {
		return [];
	}
}

/** Resolve workspace package directories (project-relative) from the root package.json */
function resolveWorkspaceDirs(projectDir: string, rootPkg: PackageJson | null): string[] {
	const ws = rootPkg?.workspaces;
	const patterns: unknown = Array.isArray(ws) ? ws : ws?.packages;
	const dirs: string[] = [];
	for (const pattern of Array.isArray(patterns) ? patterns : []) {
		if (typeof pattern !== "string") continue;
		if (pattern.includes("*")) {
			// Resolve a glob like "packages/*" or "apps/*" to concrete package dirs
			try {
				const glob = new Bun.Glob(`${pattern}/package.json`);
				for (const match of glob.scanSync({ cwd: projectDir, onlyFiles: true })) {
					dirs.push(match.replace(/[/\\]package\.json$/, "").replace(/\\/g, "/"));
				}
			} catch {
				// keep the directories found before an unreadable one
			}
		} else {
			dirs.push(posix.normalize(pattern.replace(/\\/g, "/")).replace(/\/+$/, "") || ".");
		}
	}
	return dirs.filter((dir) => !dir.split("/").includes("node_modules"));
}

function isDirectory(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

function isFile(path: string): boolean {
	try {
		return statSync(path).isFile();
	} catch {
		return false;
	}
}

/** Build the set of directories and package.json files worth inspecting */
function buildContext(projectDir: string): DetectContext {
	const rootPkg = readPackageJson(projectDir);

	// Root + immediate subdirs + workspace packages (deduped)
	const rels = new Set<string>(["."]);
	for (const name of listSubdirs(projectDir)) rels.add(name);
	for (const dir of resolveWorkspaceDirs(projectDir, rootPkg)) rels.add(dir);

	const scanRoots: ScanRoot[] = [...rels]
		.map((rel) => ({ rel, dir: rel === "." ? projectDir : join(projectDir, rel) }))
		.filter(({ dir }) => isDirectory(dir));

	const packages: { rel: string; pkg: PackageJson }[] = [];
	for (const { rel, dir } of scanRoots) {
		const pkg = rel === "." ? rootPkg : readPackageJson(dir);
		if (pkg) packages.push({ rel, pkg });
	}

	return { projectDir, packages, scanRoots };
}

function pkgHasDep(pkg: PackageJson, name: string): boolean {
	return [pkg.dependencies, pkg.devDependencies].some(
		(deps) => isRecord(deps) && Object.hasOwn(deps, name),
	);
}

function pkgLabel(rel: string): string {
	return rel === "." ? "root package.json" : `${rel}/package.json`;
}

function relPath(rel: string, name: string): string {
	return rel === "." ? name : `${rel}/${name}`;
}

/** First package (project-relative dir) declaring `name`, or null */
function findDep(ctx: DetectContext, name: string): string | null {
	for (const { rel, pkg } of ctx.packages) {
		if (pkgHasDep(pkg, name)) return rel;
	}
	return null;
}

/** First scan root containing a file/dir named `name` (top-level only), as a project-relative path */
function findFile(ctx: DetectContext, name: string): string | null {
	for (const { rel, dir } of ctx.scanRoots) {
		if (existsSync(join(dir, name))) return relPath(rel, name);
	}
	return null;
}

/** First file under `cwd` matching `pattern`, or null when there is none or `cwd` cannot be read. */
function firstMatch(pattern: string, cwd: string): string | null {
	try {
		for (const match of new Bun.Glob(pattern).scanSync({ cwd, onlyFiles: true }))
			return match.replace(/\\/g, "/");
		return null;
	} catch {
		return null;
	}
}

/** First scan root containing a `${prefix}.*` config file (top-level only) */
function findConfig(ctx: DetectContext, prefix: string): string | null {
	for (const { rel, dir } of ctx.scanRoots) {
		const match = firstMatch(`${prefix}.*`, dir);
		if (match) return relPath(rel, match);
	}
	return null;
}

/** Look for `*.proto` files directly in scan roots or under a conventional `proto/` dir */
function findProtoFiles(ctx: DetectContext): string | null {
	for (const { rel, dir } of ctx.scanRoots) {
		const direct = firstMatch("*.proto", dir);
		if (direct) return relPath(rel, direct);
		const nested = firstMatch("**/*.proto", join(dir, "proto"));
		if (nested) return relPath(rel, `proto/${nested}`);
	}
	return null;
}

/** Read a file's text, or null if missing/unreadable (tolerates comments/trailing commas). */
function readTextFile(path: string): string | null {
	try {
		return readFileSync(path, "utf-8");
	} catch {
		return null;
	}
}

/** Wrangler config file names in Wrangler's own precedence; it reads only the first one present. */
const WRANGLER_CONFIGS = ["wrangler.json", "wrangler.jsonc", "wrangler.toml"];

/** Wrangler config keys that declare a binding, with the label detection reports, in report order. */
const BINDING_KINDS: ReadonlyArray<readonly [key: string, label: string]> = [
	["d1_databases", "d1"],
	["kv_namespaces", "kv"],
	["r2_buckets", "r2"],
	["queues", "queues"],
	["workflows", "workflows"],
	["ai", "ai"],
	["hyperdrive", "hyperdrive"],
	["durable_objects", "durable-objects"],
	["send_email", "send-email"],
];

// Strings match first, so a `//` or `/*` inside one (a URL, a route pattern) is kept.
// An unterminated string or comment runs to the end of the text, which keeps both passes linear.
const JSONC_COMMENT = /("(?:[^"\\]|\\[\s\S])*(?:"|\\?$))|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;
const TRAILING_COMMA = /("(?:[^"\\]|\\[\s\S])*(?:"|\\?$))|,(?=\s*[}\]])/g;

/** JSONC as JSON: BOM, comments and trailing commas outside strings removed. */
export function stripJsonc(text: string): string {
	return text
		.replace(/^\uFEFF/, "")
		.replace(JSONC_COMMENT, (_match, string?: string) => string ?? " ")
		.replace(TRAILING_COMMA, (_match, string?: string) => string ?? "");
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isDeclared = (value: unknown): boolean =>
	Array.isArray(value)
		? value.length > 0
		: isRecord(value) &&
			Object.values(value).some((entry) => !Array.isArray(entry) || entry.length > 0);

/** A Wrangler config as an object, or null when it cannot be read or parsed. */
function readWranglerConfig(path: string): Record<string, unknown> | null {
	const text = readTextFile(path);
	if (text === null) return null;
	try {
		const parsed: unknown = path.endsWith(".toml")
			? Bun.TOML.parse(text)
			: JSON.parse(stripJsonc(text));
		return isRecord(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

const EXPORT_LABELS = new Map<unknown, string>([
	["durable-object", "durable-objects"],
	["workflow", "workflows"],
]);

const LIVE_EXPORT_STATES = new Set<unknown>([undefined, "created", "expecting-transfer"]);

/** Labels of the Durable Objects and Workflows an `exports` map declares; retired classes do not count. */
function exportLabels(block: Record<string, unknown>): string[] {
	if (!isRecord(block.exports)) return [];
	return Object.values(block.exports)
		.filter(isRecord)
		.filter((entry) => LIVE_EXPORT_STATES.has(entry.state))
		.flatMap((entry) => EXPORT_LABELS.get(entry.type) ?? []);
}

/** Labels of the binding kinds declared at the top level, in `env.<name>` blocks or in their `previews`. */
function bindingLabels(config: Record<string, unknown>): string[] {
	const envs = isRecord(config.env) ? Object.values(config.env).filter(isRecord) : [];
	const blocks = [config, ...envs].flatMap((scope) =>
		isRecord(scope.previews) ? [scope, scope.previews] : [scope],
	);
	const exported = new Set(blocks.flatMap(exportLabels));
	return BINDING_KINDS.filter(
		([key, label]) => exported.has(label) || blocks.some((block) => isDeclared(block[key])),
	).map(([, label]) => label);
}

/** The Wrangler config of each scan root (the one Wrangler reads), as sorted project-relative paths. */
function findWranglerConfigs(ctx: DetectContext): string[] {
	return ctx.scanRoots
		.flatMap(({ rel, dir }) => {
			const name = WRANGLER_CONFIGS.find((candidate) => isFile(join(dir, candidate)));
			return name ? [relPath(rel, name)] : [];
		})
		.sort();
}

/**
 * Whether tsconfig text sets target/module/lib to ESNext or ES2022+. A lenient text scan:
 * tsconfig files routinely carry comments and trailing commas that would break JSON.parse.
 */
export function tsconfigTextTargetsEsnext(text: string): boolean {
	const modern = /es(?:next|20(?:2[2-9]|[3-9]\d))/i; // ESNext or ES2022..ES2099
	const keyValue = /"(?:target|module|lib)"\s*:\s*(?:"([^"]*)"|\[([^\]]*)\])/gi;
	return [...text.matchAll(keyValue)].some((m) => modern.test(m[1] ?? m[2] ?? ""));
}

/** First scan root whose tsconfig.json targets ESNext or ES2022+. */
function tsconfigTargetsEsnext(ctx: DetectContext): string | null {
	for (const { rel, dir } of ctx.scanRoots) {
		const text = readTextFile(join(dir, "tsconfig.json"));
		if (text && tsconfigTextTargetsEsnext(text)) return relPath(rel, "tsconfig.json");
	}
	return null;
}

/** Whether a package.json's engines.node floor is >= `major` (first integer in the range). */
function enginesNodeAtLeast(pkg: PackageJson, major: number): boolean {
	const range = pkg.engines?.node;
	if (typeof range !== "string") return false;
	const m = range.match(/(\d+)/);
	return m ? Number(m[1]) >= major : false;
}

/** First `.mjs` file in a bounded search: each scan root's top level + bin/, src/, scripts/. */
function findMjs(ctx: DetectContext): string | null {
	const subs = ["", "bin", "src", "scripts"];
	for (const { rel, dir } of ctx.scanRoots) {
		for (const sub of subs) {
			const searchDir = sub ? join(dir, sub) : dir;
			const match = firstMatch("*.mjs", searchDir); // non-recursive: never descends into node_modules
			if (match) return relPath(rel, sub ? `${sub}/${match}` : match);
		}
	}
	return null;
}

const DETECTORS: StackDetector[] = [
	{
		name: "solidjs",
		detect: (ctx) => {
			const at = findDep(ctx, "solid-js");
			return at ? { name: "solidjs", reason: `found solid-js in ${pkgLabel(at)}` } : null;
		},
	},
	{
		name: "vite",
		detect: (ctx) => {
			const dep = findDep(ctx, "vite");
			if (dep) return { name: "vite", reason: `found vite in ${pkgLabel(dep)}` };
			const config = findConfig(ctx, "vite.config") ?? findConfig(ctx, "vitest.config");
			return config ? { name: "vite", reason: `found ${config}` } : null;
		},
	},
	{
		name: "vanilla-extract",
		detect: (ctx) => {
			const at = findDep(ctx, "@vanilla-extract/css");
			return at
				? { name: "vanilla-extract", reason: `found @vanilla-extract/css in ${pkgLabel(at)}` }
				: null;
		},
	},
	{
		name: "rust-wasm",
		detect: (ctx) => {
			const f = findFile(ctx, "Cargo.toml");
			return f ? { name: "rust-wasm", reason: `found ${f}` } : null;
		},
	},
	{
		name: "protobuf",
		detect: (ctx) => {
			const buf =
				findFile(ctx, "buf.yaml") ??
				findFile(ctx, "buf.gen.yaml") ??
				findFile(ctx, "buf.work.yaml");
			if (buf) return { name: "protobuf", reason: `found ${buf}` };
			const proto = findProtoFiles(ctx);
			return proto ? { name: "protobuf", reason: `found ${proto}` } : null;
		},
	},
	{
		name: "cloudflare",
		detect: (ctx) => {
			const files = findWranglerConfigs(ctx);
			if (files.length === 0) return null;
			const found = new Set(
				files.flatMap((file) => {
					const config = readWranglerConfig(join(ctx.projectDir, file));
					return config ? bindingLabels(config) : [];
				}),
			);
			const bindings = BINDING_KINDS.map(([, label]) => label).filter((label) => found.has(label));
			const reason = `found ${files.join(", ")}`;
			if (bindings.length === 0) return { name: "cloudflare", reason };
			return { name: "cloudflare", reason: `${reason} (${bindings.join(", ")})`, bindings };
		},
	},
	{
		name: "i18n-typesafe",
		detect: (ctx) => {
			const at = findDep(ctx, "typesafe-i18n");
			if (at) return { name: "i18n-typesafe", reason: `found typesafe-i18n in ${pkgLabel(at)}` };
			const f = findFile(ctx, ".typesafe-i18n.json");
			return f ? { name: "i18n-typesafe", reason: `found ${f}` } : null;
		},
	},
	{
		name: "playwright",
		detect: (ctx) => {
			const dep = findDep(ctx, "@playwright/test");
			if (dep) return { name: "playwright", reason: `found @playwright/test in ${pkgLabel(dep)}` };
			const config = findConfig(ctx, "playwright.config");
			return config ? { name: "playwright", reason: `found ${config}` } : null;
		},
	},
	{
		name: "storybook",
		detect: (ctx) => {
			const dep = findDep(ctx, "storybook");
			if (dep) return { name: "storybook", reason: `found storybook in ${pkgLabel(dep)}` };
			const dir = findFile(ctx, ".storybook");
			return dir ? { name: "storybook", reason: `found ${dir}/ directory` } : null;
		},
	},
	{
		name: "capacitor",
		detect: (ctx) => {
			const capgo = findDep(ctx, "@capgo/capacitor-updater");
			if (capgo)
				return {
					name: "capacitor",
					reason: `found @capgo/capacitor-updater in ${pkgLabel(capgo)}`,
				};
			const core = findDep(ctx, "@capacitor/core");
			if (core) return { name: "capacitor", reason: `found @capacitor/core in ${pkgLabel(core)}` };
			const config = findConfig(ctx, "capacitor.config");
			return config ? { name: "capacitor", reason: `found ${config}` } : null;
		},
	},
	{
		name: "esnext",
		detect: (ctx) => {
			const ts = tsconfigTargetsEsnext(ctx);
			if (ts) return { name: "esnext", reason: `found ESNext target in ${ts}` };
			const mod = ctx.packages.find(({ pkg }) => pkg.type === "module");
			if (mod) return { name: "esnext", reason: `found "type":"module" in ${pkgLabel(mod.rel)}` };
			const eng = ctx.packages.find(({ pkg }) => enginesNodeAtLeast(pkg, MIN_MODERN_NODE_MAJOR));
			if (eng)
				return {
					name: "esnext",
					reason: `found engines.node >=${MIN_MODERN_NODE_MAJOR} in ${pkgLabel(eng.rel)}`,
				};
			const mjs = findMjs(ctx);
			if (mjs) return { name: "esnext", reason: `found ${mjs}` };
			return null;
		},
	},
];

/** Scan a project directory (root + subdirs + workspace packages) and detect which stacks are present */
export function detectStacks(projectDir: string): DetectedStack[] {
	const ctx = buildContext(projectDir);
	const detected: DetectedStack[] = [];
	for (const detector of DETECTORS) {
		try {
			const result = detector.detect(ctx);
			if (result) detected.push(result);
		} catch {
			// a failing detector skips only itself
		}
	}
	return detected;
}
