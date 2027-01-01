import { copyFile as fsCopyFile, readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tsconfigTextTargetsEsnext } from "./detect.js";
import {
	assertValidBranchNames,
	assertValidHookCommands,
	buildBranchGuard,
	buildPostToolUseHooks,
	DEFAULT_PROTECTED_BRANCHES,
	SKILL_EVAL_COMMAND,
} from "./hook-commands.js";
import { mergeSettings } from "./settings-merge.js";
import type { ClaudeToolkitConfig, ResolvedConfig, StackPack } from "./types.js";
import {
	copyDir,
	copyFileEnsureDir,
	exists,
	readJson,
	removePath,
	writeFileEnsureDir,
} from "./utils.js";

const TOOLKIT_ROOT = resolve(import.meta.dirname, "..");

/** Skills in core/skills with their skills/README.md description. A skill missing here is not shipped. */
const CORE_SKILLS: Record<string, string> = {
	"ct-intent": "Why before how: a short interview, saved as an intent file",
	"ct-systematic-debugging": "Four-phase debugging methodology, root cause analysis",
	"ct-testing-patterns": "Test-driven development workflow and patterns",
	"ct-typescript-conventions": "TypeScript strict mode, conventions, and TS7 compiler selection",
	"ct-verification-before-completion": "Evidence-based completion claims protocol",
	"ct-code-style": "Code structure & style: guard clauses, lookup tables, no magic values",
};

/** File in .claude/ recording the toolkit version that last generated it. */
const MARKER_FILE = ".toolkit-version";

/** The installed toolkit version, read from the toolkit's own package.json. */
export async function readToolkitVersion(): Promise<string> {
	const { version } = await readJson<{ version: string }>(join(TOOLKIT_ROOT, "package.json"));
	return version;
}

/** The version recorded in `<projectDir>/.claude/.toolkit-version`, or null when absent. */
export async function readMarker(projectDir: string): Promise<string | null> {
	const markerPath = join(projectDir, ".claude", MARKER_FILE);
	if (!exists(markerPath)) return null;
	return (await readFile(markerPath, "utf-8")).trim();
}

/** Resolve the full configuration by merging core + stacks + project config */
async function resolveConfig(config: ClaudeToolkitConfig): Promise<ResolvedConfig> {
	// Fail before anything is written when a branch name is unsafe to quote into a hook.
	assertValidBranchNames(config.git?.protectedBranches ?? DEFAULT_PROTECTED_BRANCHES);

	const stacks: ResolvedConfig["stacks"] = [];
	const allMappings: Record<string, string> = {};

	// Load stack packs
	for (const stackName of config.stacks) {
		const stackDir = join(TOOLKIT_ROOT, "stacks", stackName);
		const stackJsonPath = join(stackDir, "stack.json");
		if (exists(stackJsonPath)) {
			const pack = await readJson<StackPack>(stackJsonPath);
			stacks.push({ ...pack, id: stackName });
			Object.assign(allMappings, pack.defaultMappings);
		}
	}

	// Project mappings override stack defaults
	if (config.directoryMappings) {
		Object.assign(allMappings, config.directoryMappings);
	}

	// Resolve hooks with package manager defaults (an empty installCommand means "use the default")
	const installCmd =
		config.hooks?.installCommand ||
		(config.packageManager === "bun" ? "bun install" : `${config.packageManager} install`);

	const hooks = {
		...config.hooks,
		installCommand: installCmd,
	};
	// Allowlist every hook command, including the derived install command, before
	// anything is written: an invalid value throws an error naming its field and value.
	assertValidHookCommands(hooks);

	// flat() also accepts a bare string, which an unchecked config can hold.
	const excluded = [config.excludeSkills ?? []].flat();
	const unknown = excluded.filter((s) => !Object.hasOwn(CORE_SKILLS, s));
	if (unknown.length > 0) {
		console.warn(
			`[claude-toolkit] excludeSkills ignores ${JSON.stringify(unknown)}: not core skills. Core skills: ${Object.keys(CORE_SKILLS).join(", ")}.`,
		);
	}
	const skills = Object.keys(CORE_SKILLS).filter((s) => !excluded.includes(s));

	return { config, skills, directoryMappings: allMappings, hooks, stacks };
}

/** Remove only `ct-` prefixed entries in a directory (preserves user-authored files). */
async function removeCtPrefixed(dir: string): Promise<void> {
	if (!exists(dir)) return;
	const entries = await readdir(dir);
	await Promise.all(
		entries.filter((e) => e.startsWith("ct-")).map((e) => removePath(join(dir, e))),
	);
}

/**
 * Remove toolkit-generated artifacts from .claude/ before a rebuild, so a stack
 * removed from the config doesn't leave an orphaned skill behind.
 *
 * Scoped to what the toolkit owns: `ct-` prefixed skills/agents, the rules named
 * after a core skill, the generated skills index, the `ct/` command namespace, and the toolkit's own hook files.
 * `.claude/skills`, `/agents`, `/rules` and `/hooks` are shared Claude Code namespaces, so
 * any user-authored files there — and the user files at the .claude root
 * (settings.local.json, user-team-info.json, tasks/) — are preserved.
 * (.gitignore is a single generated file, overwritten by generate. settings.json is
 * merged by generateSettings: only `# claude-toolkit:` hook entries are replaced.)
 */
async function removeGenerated(claudeDir: string): Promise<void> {
	const coreHooks = join(TOOLKIT_ROOT, "core", "hooks");
	const hookFiles = exists(coreHooks) ? await readdir(coreHooks) : [];
	await Promise.all([
		removeCtPrefixed(join(claudeDir, "skills")),
		removeCtPrefixed(join(claudeDir, "agents")),
		...Object.keys(CORE_SKILLS).map((s) => removePath(join(claudeDir, "rules", `${s}.md`))),
		removePath(join(claudeDir, "skills", "README.md")),
		removePath(join(claudeDir, "commands", "ct")),
		// Toolkit hook files (copied from core/hooks) + the generated skill-rules.json.
		...hookFiles.map((f) => removePath(join(claudeDir, "hooks", f))),
		removePath(join(claudeDir, "hooks", "skill-rules.json")),
		// Stale file from prior installs: skill-eval.js was renamed to .cjs.
		removePath(join(claudeDir, "hooks", "skill-eval.js")),
	]);
}

/** Generate the .claude/ directory from resolved config */
export async function generate(
	projectDir: string,
	config: ClaudeToolkitConfig,
	options: { quiet?: boolean; scaffold?: boolean } = {},
): Promise<void> {
	const resolved = await resolveConfig(config);
	const claudeDir = join(projectDir, ".claude");

	// 0. Clean previously-generated output so removed stacks don't leave stale skills.
	await removeGenerated(claudeDir);

	// 1. Copy core hooks
	await copyDir(join(TOOLKIT_ROOT, "core", "hooks"), join(claudeDir, "hooks"));

	// 2. Copy core skills, except those in excludeSkills
	for (const skill of resolved.skills) {
		await copyDir(join(TOOLKIT_ROOT, "core", "skills", skill), join(claudeDir, "skills", skill));
	}

	// 2b. Copy the rule that ships with a core skill, if it has one. Claude Code loads
	//     .claude/rules/ in every session, so a rule works even when its skill never runs.
	for (const skill of resolved.skills) {
		const rulePath = join(TOOLKIT_ROOT, "core", "rules", `${skill}.md`);
		if (exists(rulePath)) {
			await copyFileEnsureDir(rulePath, join(claudeDir, "rules", `${skill}.md`));
		}
	}

	// 3. Copy core commands (namespaced under ct/)
	await copyDir(join(TOOLKIT_ROOT, "core", "commands", "ct"), join(claudeDir, "commands", "ct"));

	// 4. Copy core agents
	await copyDir(join(TOOLKIT_ROOT, "core", "agents"), join(claudeDir, "agents"));

	// 5. Copy stack-specific skills
	for (const stackName of config.stacks) {
		const stackSkillsDir = join(TOOLKIT_ROOT, "stacks", stackName, "skills");
		if (exists(stackSkillsDir)) {
			await copyDir(stackSkillsDir, join(claudeDir, "skills"));
		}
	}

	// 5b. Copy stack-specific commands into the ct/ namespace. Only installs when
	//     the owning stack is active; removeGenerated() already deletes the whole
	//     .claude/commands/ct dir each rebuild, so a removed stack leaves no orphan.
	for (const stackName of config.stacks) {
		const stackCommandsDir = join(TOOLKIT_ROOT, "stacks", stackName, "commands");
		if (exists(stackCommandsDir)) {
			await copyDir(stackCommandsDir, join(claudeDir, "commands", "ct"));
		}
	}

	// 6. Generate skill-rules.json
	await generateSkillRules(claudeDir, resolved);

	// 7. Generate settings.json
	await generateSettings(claudeDir, resolved);

	// 8. Generate .claude/.gitignore
	await writeFileEnsureDir(
		join(claudeDir, ".gitignore"),
		[
			"# User-specific configuration",
			"user-team-info.json",
			"",
			"# Local settings (personal overrides)",
			"settings.local.json",
			"",
			"# Task-specific context",
			"tasks/",
			"",
			"# Toolkit regeneration marker",
			".toolkit-version",
			"",
		].join("\n"),
	);

	// 9. Scaffold base configs into the project root (committed files). Skipped by
	//    `refresh` (scaffold: false), which must never write committed files.
	if (options.scaffold !== false) {
		await scaffoldConfigs(projectDir, resolved, options.quiet);
	}

	// 10. Generate skills README
	await generateSkillsReadme(claudeDir, resolved);

	// Record the toolkit version that produced this output — `refresh` compares against it.
	const version = await readToolkitVersion();
	await writeFileEnsureDir(join(claudeDir, MARKER_FILE), `${version}\n`);

	if (!options.quiet) {
		console.log(
			`Generated .claude/ with ${resolved.stacks.length} stack(s) and ${resolved.skills.length} core skills`,
		);
	}
}

/** Generate skill-rules.json from resolved config */
async function generateSkillRules(claudeDir: string, resolved: ResolvedConfig): Promise<void> {
	// Load all SKILL.md files to build the rules
	const rules: Record<string, unknown> = {};

	// Load skill rules from each stack's stack.json
	for (const stackName of resolved.config.stacks) {
		const stackJsonPath = join(TOOLKIT_ROOT, "stacks", stackName, "stack.json");
		if (exists(stackJsonPath)) {
			const pack = await readJson<StackPack>(stackJsonPath);
			if (pack.skillRules) {
				Object.assign(rules, pack.skillRules);
			}
		}
	}

	// Load core skill rules template
	const coreRulesPath = join(TOOLKIT_ROOT, "templates", "skill-rules.base.json");
	const baseRules = exists(coreRulesPath)
		? await readJson<{ skills?: Record<string, unknown> }>(coreRulesPath)
		: {};
	const coreRules = Object.fromEntries(
		Object.entries(baseRules.skills ?? {}).filter(([skill]) => resolved.skills.includes(skill)),
	);

	const skillRules = {
		$schema: "./skill-rules.schema.json",
		version: "2.0",
		config: {
			minConfidenceScore: 3,
			showMatchReasons: true,
			maxSkillsToShow: 5,
		},
		scoring: {
			keyword: 2,
			keywordPattern: 3,
			pathPattern: 4,
			directoryMatch: 5,
			intentPattern: 4,
			contentPattern: 3,
			contextPattern: 2,
		},
		directoryMappings: resolved.directoryMappings,
		skills: {
			...coreRules,
			...rules,
		},
	};

	await writeFileEnsureDir(
		join(claudeDir, "hooks", "skill-rules.json"),
		`${JSON.stringify(skillRules, null, 2)}\n`,
	);
}

/** Tools whose edits trigger the PreToolUse and PostToolUse hooks. */
const EDIT_TOOLS_MATCHER = "Edit|MultiEdit|Write";
/** Top-level settings.json keys the toolkit sets only when they are missing. */
const SETTINGS_DEFAULTS = { includeCoAuthoredBy: true };
/** settings.json `env` entries the toolkit sets only when they are missing. */
const SETTINGS_ENV_DEFAULTS = {
	INSIDE_CLAUDE_CODE: "1",
	BASH_DEFAULT_TIMEOUT_MS: "420000",
	BASH_MAX_TIMEOUT_MS: "420000",
};
/** Windows editors may save settings.json with a leading byte-order mark (U+FEFF). */
const BYTE_ORDER_MARK = 0xfeff;

/**
 * The existing settings.json as an object; {} when there is none. A file that is not a
 * JSON object is copied to settings.json.bak (with a warning) and replaced.
 */
async function readExistingSettings(settingsPath: string): Promise<Record<string, unknown>> {
	if (!exists(settingsPath)) return {};
	try {
		const raw = await readFile(settingsPath, "utf-8");
		const text = raw.charCodeAt(0) === BYTE_ORDER_MARK ? raw.slice(1) : raw;
		const parsed: unknown = JSON.parse(text);
		if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
			return parsed as Record<string, unknown>;
		}
	} catch {
		// Not valid JSON: back it up below.
	}
	await fsCopyFile(settingsPath, `${settingsPath}.bak`);
	console.warn(
		"[claude-toolkit] .claude/settings.json is not a JSON object; saved it as settings.json.bak and wrote a new one.",
	);
	return {};
}

/** Merge the toolkit's hooks and defaults into .claude/settings.json. */
async function generateSettings(claudeDir: string, resolved: ResolvedConfig): Promise<void> {
	const branchGuard = buildBranchGuard(resolved.config.git);
	// Hook commands were allowlisted in resolveConfig (assertValidHookCommands).
	const postToolUseHooks = buildPostToolUseHooks(resolved.hooks);
	const settingsPath = join(claudeDir, "settings.json");

	const settings = mergeSettings(await readExistingSettings(settingsPath), {
		defaults: SETTINGS_DEFAULTS,
		env: SETTINGS_ENV_DEFAULTS,
		hooks: {
			UserPromptSubmit: [{ hooks: [{ type: "command", command: SKILL_EVAL_COMMAND, timeout: 5 }] }],
			PreToolUse:
				branchGuard === null
					? []
					: [
							{
								matcher: EDIT_TOOLS_MATCHER,
								hooks: [{ type: "command", command: branchGuard, timeout: 5 }],
							},
						],
			PostToolUse: postToolUseHooks.map((hook) => ({
				matcher: EDIT_TOOLS_MATCHER,
				hooks: [hook],
			})),
		},
	});

	await writeFileEnsureDir(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
}

/** Whether a bare run is about to scaffold a tsconfig.json that targets ESNext (none exists yet). */
export async function willScaffoldEsnextTsconfig(projectDir: string): Promise<boolean> {
	if (exists(join(projectDir, "tsconfig.json"))) return false;
	const template = await readFile(
		join(TOOLKIT_ROOT, "templates", "configs", "tsconfig.base.json"),
		"utf-8",
	);
	return tsconfigTextTargetsEsnext(template);
}

/** Files Biome reads for `vcs.useIgnoreFile`; when none is a non-empty file it stops with a configuration error. */
const BIOME_IGNORE_FILES = [".gitignore", ".ignore", join(".git", "info", "exclude")];
const USE_IGNORE_FILE = '"useIgnoreFile": true';

async function hasBiomeIgnoreFile(projectDir: string): Promise<boolean> {
	const sizes = await Promise.all(
		BIOME_IGNORE_FILES.map((file) =>
			stat(join(projectDir, file)).then(
				(s) => (s.isFile() ? s.size : 0),
				() => 0,
			),
		),
	);
	return sizes.some((size) => size > 0);
}

/** Scaffold base config files (biome.json, tsconfig.json) into the project */
async function scaffoldConfigs(
	projectDir: string,
	resolved: ResolvedConfig,
	quiet = false,
): Promise<void> {
	if (resolved.config.scaffoldConfigs === false) return;

	const configsDir = join(TOOLKIT_ROOT, "templates", "configs");
	const configs = [
		{ src: "biome.base.json", dest: "biome.json" },
		{ src: "tsconfig.base.json", dest: "tsconfig.json" },
	];

	for (const { src, dest } of configs) {
		const destPath = join(projectDir, dest);
		if (exists(destPath)) {
			if (!quiet) console.log(`  Skipped ${dest} (already exists)`);
		} else if (dest === "biome.json" && !(await hasBiomeIgnoreFile(projectDir))) {
			const text = await readFile(join(configsDir, src), "utf-8");
			await writeFileEnsureDir(destPath, text.replace(USE_IGNORE_FILE, '"useIgnoreFile": false'));
			if (!quiet) console.log(`  Scaffolded ${dest} (vcs.useIgnoreFile off: no .gitignore yet)`);
		} else {
			await fsCopyFile(join(configsDir, src), destPath);
			if (!quiet) console.log(`  Scaffolded ${dest}`);
		}
	}
}

/** Generate skills/README.md */
async function generateSkillsReadme(claudeDir: string, resolved: ResolvedConfig): Promise<void> {
	let content = "# Claude Code Skills\n\n";
	content += "Auto-generated by claude-toolkit. Do not edit manually.\n\n";
	content += "## Core Skills\n\n";
	content += "| Skill | Description |\n";
	content += "|-------|-------------|\n";
	for (const skill of resolved.skills) {
		content += `| ${skill} | ${CORE_SKILLS[skill]} |\n`;
	}
	content += "\n## Stack Skills\n\n";
	content += "| Skill | Stack | Description |\n";
	content += "|-------|-------|-------------|\n";

	for (const stack of resolved.stacks) {
		for (const [skill, { description }] of Object.entries(stack.skillRules ?? {})) {
			content += `| ${skill} | ${stack.id} | ${description} |\n`;
		}
	}

	content += "\n---\n\n*Generated from claude-toolkit.config.ts*\n";

	await writeFileEnsureDir(join(claudeDir, "skills", "README.md"), content);
}
