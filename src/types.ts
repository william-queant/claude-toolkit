/** Available stack identifiers */
export type StackName =
	| "solidjs"
	| "vanilla-extract"
	| "rust-wasm"
	| "protobuf"
	| "cloudflare"
	| "i18n-typesafe"
	| "vite"
	| "playwright"
	| "storybook"
	| "capacitor"
	| "esnext"
	| (string & {});

/**
 * Hook configuration for post-tool-use automation. Every command may only contain
 * letters, digits, spaces and . _ / @ : = + - (anything else fails generation);
 * put pipes, quotes or && in a package.json script and use "bun run <script>".
 */
export interface HookConfig {
	/** Formatter run on each edited JS/TS file (e.g., "bun run biome check --write --no-errors-on-unmatched") */
	formatter?: string;
	/** Test runner run on each edited test file (e.g., "bun run vitest run") */
	testRunner?: string;
	/** Type checker command (e.g., "bun run tsc --noEmit"); runs on edit only with typeCheckOnEdit */
	typeCheck?: string;
	/** Run typeCheck after every .ts/.tsx/.mts/.cts edit. Default: false */
	typeCheckOnEdit?: boolean;
	/** Additional check commands run after .rs edits (e.g., ["cargo check --target wasm32-unknown-unknown"]) */
	extraChecks?: string[];
	/** Dependency install command (e.g., "bun install") — inferred from packageManager if omitted */
	installCommand?: string;
	/** Run installCommand after package.json edits. Default: false */
	autoInstall?: boolean;
}

/** Git workflow configuration */
export interface GitConfig {
	/** Branch name prefix (e.g., "feat" → "feat/feature-name") */
	branchPrefix?: string;
	/** Branches protected from direct edits */
	protectedBranches?: string[];
	/** Allow edits on a protected branch that has no commit yet, as in a new repository. Default: true */
	allowUnbornBranch?: boolean;
	/** Commit format (default: conventional commits) */
	commitFormat?: "conventional" | "freeform";
}

/** Project metadata used in CLAUDE.md generation */
export interface ProjectInfo {
	/** Project name */
	name?: string;
	/** Short project description */
	description?: string;
	/** Key directories and their purpose */
	directories?: Record<string, string>;
	/** Common dev commands */
	commands?: Record<string, string>;
}

/** Main toolkit configuration */
export interface ClaudeToolkitConfig {
	/** Stack packs to activate */
	stacks: StackName[];
	/** Package manager to use */
	packageManager: "bun" | "npm" | "pnpm" | "yarn";
	/** Hook automation config */
	hooks?: HookConfig;
	/** Path → skill mappings, merged with stack defaults: a folder (`src/components`) or a glob (`src/components/*.tsx`), matched against paths named in a prompt */
	directoryMappings?: Record<string, string>;
	/** Git workflow config */
	git?: GitConfig;
	/** Project info for CLAUDE.md generation */
	project?: ProjectInfo;
	/** Additional custom skills to include (paths relative to project root) */
	customSkills?: string[];
	/** Core skills to leave out, with the rule that ships with them */
	excludeSkills?: string[];
	/** Whether to scaffold base configs (biome.json, tsconfig.json) on init. Default: true */
	scaffoldConfigs?: boolean;
}

/** Stack pack metadata (loaded from stack.json) */
export interface StackPack {
	name: string;
	description: string;
	defaultMappings: Record<string, string>;
	fileExtensions: string[];
	hookOverrides?: Partial<HookConfig>;
	/** Skill-eval rules keyed by skill name, one per skill the stack ships */
	skillRules?: Record<string, { description: string }>;
}

/** Resolved configuration after merging core + stacks + project config */
export interface ResolvedConfig {
	config: ClaudeToolkitConfig;
	skills: string[];
	directoryMappings: Record<string, string>;
	hooks: HookConfig;
	/** Enabled stack packs, each with the stack name from the config as `id` */
	stacks: (StackPack & { id: StackName })[];
}
