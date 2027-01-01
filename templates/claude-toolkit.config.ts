import { defineConfig } from "claude-toolkit/config";

export default defineConfig({
	// Stack packs to activate — each adds skills (with their suggestion rules) and path mappings
	stacks: [],

	// Package manager used for install/run commands
	packageManager: "bun",

	// Hook automation — commands run exactly as written after Claude edits a matching file, from
	// the repo root. A command may only use letters, digits, spaces and . _ / @ : = + -; for
	// anything else, add a package.json script and reference it with your package manager
	// (e.g. "bun run <script>"). In a monorepo, target a package: "bun run --cwd apps/web vitest run".
	hooks: {
		formatter: "bun run biome check --write --no-errors-on-unmatched",
		testRunner: "bun run vitest run",
		typeCheck: "bun run tsc --noEmit", // runs after edits only with typeCheckOnEdit: true
		// typeCheckOnEdit: true, // run typeCheck after every .ts/.tsx/.mts/.cts edit (slow on large projects)
		// autoInstall: true, // run the install command after every package.json edit
		// extraChecks: ['cargo check --target wasm32-unknown-unknown'], // runs at the repo root: add --manifest-path DIR/Cargo.toml for a crate in a subfolder
	},

	// Path → skill mappings, merged with stack defaults: a folder ('src/components') or a glob ('src/**/*.stories.tsx'), matched against paths named in a prompt
	directoryMappings: {
		// 'src/components': 'my-skill',
	},

	// Core skills to leave out of .claude/, by name
	// excludeSkills: ["ct-code-style"],

	// Git workflow configuration
	git: {
		branchPrefix: "dev",
		protectedBranches: ["main"],
		// allowUnbornBranch: false, // also block edits before a new repository's first commit
	},

	// Project metadata for CLAUDE.md generation
	project: {
		name: "my-project",
		description: "Project description",
	},
});
