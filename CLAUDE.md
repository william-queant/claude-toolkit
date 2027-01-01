# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Quick Start Commands

```bash
# Development
bun install              # Install dependencies (prepare runs husky)
bun run typecheck        # Run TypeScript type checking
bun run lint:check       # Check code style (read-only)
bun run lint             # Format and fix code style
bun test                 # Run the test suite (tests/*.test.ts)
bun run check:pack       # Tarball guard: no install scripts, shell/env access or docs/ in the package
bun run check:smoke      # Pack, install into a temp project, type-check the config template, run refresh

# Generate or regenerate .claude/ configuration (in a consumer project)
bunx claude-toolkit              # Create config (if missing) + regenerate .claude/
bunx claude-toolkit --update     # Also pull newly-detected stacks into config
bunx claude-toolkit refresh      # Regenerate only if the toolkit version changed (for "prepare")
```

## Architecture Overview

**claude-toolkit** is a zero-config configuration generator for Claude Code. It auto-detects your project's tech stacks (SolidJS, Vite, Playwright, Cloudflare, etc.) and generates a `.claude/` directory with skills, hooks, commands, and agents that Claude Code automatically loads. This means:

1. No repeated explanations of project conventions—the config is persistent and team-wide
2. Stack drift detection: if your project evolves, the toolkit detects changes and suggests updates
3. Regeneration on toolkit upgrades without install scripts: consumers add `"prepare": "claude-toolkit refresh || exit 0"` to their own `package.json`, and `claude-toolkit refresh` rebuilds `.claude/` only when `.claude/.toolkit-version` differs from the installed toolkit version. The package itself ships no install-time scripts (enforced by `bun run check:pack`)

### Core Flow

1. **Detection** (`src/detect.ts`): Scans `package.json` dependencies, workspace structure, and config files (vite.config.ts, wrangler.toml, etc.) to identify which stacks are in use
2. **Configuration** (`src/types.ts`): User creates `claude-toolkit.config.ts` (scaffolded on first run with detected stacks pre-filled) that specifies stacks, package manager, hooks, and git config
3. **Generation** (`src/generator.ts`): Merges core skills + stack-specific skills, resolves hooks with package manager defaults (allowlisting every hook command first), and writes the `.claude/` directory cleanly so removed stacks leave no orphaned files; `.claude/settings.json` is merged rather than overwritten

### Directory Structure

- **`src/`** — Core logic
  - `index.ts`: Public API exports (primarily `defineConfig()` and `detectStacks()`)
  - `config.ts`: The types-only entry `claude-toolkit/config` (`exports["./config"]`): `defineConfig` and the config types, imported from `./types.js` with `import type` only, so a consumer's strict type-check never reaches Node or Bun code. Keep `types.ts` free of imports
  - `types.ts`: `ClaudeToolkitConfig`, `StackPack`, `StackName` type definitions and interfaces
  - `detect.ts`: Stack detection by scanning dependencies and config files; returns a list of detected stacks with reasons. The cloudflare detector reads, in each scan root, the one Wrangler config Wrangler reads (`WRANGLER_CONFIGS` order; JSON and JSONC through `stripJsonc`, TOML through `Bun.TOML.parse`) and reports the binding kinds (top level, `env.*`, `previews`, `exports`) in its reason and in `DetectedStack.bindings`. Detection never throws: glob lookups go through `firstMatch` or their own try/catch, and each detector runs in its own try/catch
  - `generator.ts`: Loads stack packs from `stacks/*/stack.json`, merges them with core assets, and writes `.claude/` and supporting config files (biome.json, tsconfig.json if scaffolding is enabled). Also owns the `.claude/.toolkit-version` marker (`readToolkitVersion()`, `readMarker()`), validates `git.protectedBranches` before anything is written, allowlists hook commands in `resolveConfig`, and merges `.claude/settings.json` (`generateSettings`)
  - `hook-commands.ts`: The hook-command allowlist (`HOOK_COMMAND_PATTERN`, `isAllowedHookCommand`, `assertValidHookCommands`), `DEFAULT_HOOKS`, `parseHookCommand` (which tool a bun/bunx/npm/npx/pnpm/yarn `run`/`exec`/`x` command needs and the directory it looks in; every other command is guarded on its runner only) and the POSIX `sh` builders for the protected-branch guard (`buildBranchGuard`, with `BRANCH_NAME_PATTERN` and `assertValidBranchNames`), the PostToolUse hooks and the skill-eval command; every toolkit hook command starts with a `# claude-toolkit:<id>` marker line
  - `settings-merge.ts`: Pure merge of the toolkit's hooks and defaults into an existing `settings.json`; it owns only `# claude-toolkit:` hook entries plus the unmarked entries 0.17 and earlier wrote
  - `refresh-hint.ts`: Builds the "add a `prepare` script" hint printed by bare CLI runs (pure; per-package-manager wording, `postinstall` for Yarn 2+)
  - `utils.ts`: File I/O helpers (`readJson`, `writeFileEnsureDir`, `copyDir`, `exists`, `removePath`)

- **`bin/`** — CLI entry point
  - `cli.ts`: Main idempotent command (config creation, drift detection, generation) plus `refresh`, which regenerates `.claude/` only when the toolkit version changed and never writes committed files. Bare runs print the `prepare` hint until the consumer's `package.json` runs `claude-toolkit refresh`

- **`core/`** — Assets for every project, whatever its stacks (generated into `.claude/`)
  - `skills/`: Core skills (intent, systematic-debugging, testing-patterns, typescript-conventions, verification-before-completion, code-style). `CORE_SKILLS` in `generator.ts` lists them: a skill missing there is not shipped, and `excludeSkills` filters that list for the copied folders, `skills/README.md` and `skill-rules.json`
  - `rules/`: Rules that ship with a core skill, one file named after it (`ct-intent.md`), copied to `.claude/rules/` unless `excludeSkills` names the skill. Claude Code loads them in every session of every project: keep them to a few lines
  - `hooks/`: `skill-eval.cjs` (the UserPromptSubmit hook: prints one advisory line naming relevant skills), `hook-input.cjs` (fs-only helper the PostToolUse hooks and the branch guard call: `path`, `has-tool <name> [<dir> [<scope>]]`, `context`) and `skill-rules.schema.json`. The PostToolUse hook commands themselves are built by `src/hook-commands.ts` and written into `settings.json`
  - `commands/`: CLI commands under the `ct:` namespace (code-quality, pr-review, onboard, ticket, etc.)
  - `agents/`: Agent definitions (code-reviewer, github-workflow)

- **`stacks/`** — Stack-specific implementations
  - Each stack folder (e.g., `stacks/solidjs/`, `stacks/cloudflare/`) contains:
    - `stack.json`: Metadata (name, description, file extensions, default path → skill mappings)
    - `skills/`: Stack-specific skills (e.g., SolidJS reactivity, Vite build config)
    - `agents/`: Stack-specific agents (optional; no stack ships any yet)
  - Each stack's `stack.json` is parsed in `generator.ts` and merged into the resolved config

- **`templates/`** — Scaffold templates
  - `claude-toolkit.config.ts`: Template for user-facing config file; stacks detected on first run are injected here
  - `configs/`: Configuration templates for base projects (biome.json, tsconfig.json) — copied if scaffolding is enabled

- **`scripts/`** — Dev-only release checks (not in `package.json` `files`, never shipped)
  - `check-pack.ts`: `bun run check:pack` — fails if `npm pack` would ship an install script, `child_process`/`process.env`/`Bun.spawn`/`Bun.$`/`execSync`/`execFile`/`eval(` in a code file, or anything under `docs/`; `--publish` also rejects `prepare`
  - `check-smoke.ts`: `bun run check:smoke` — packs the tarball, installs it into a temp consumer, type-checks the shipped config template under strict settings with no `@types` package in three module-resolution modes (`bundler`, `node16`, `nodenext`), and checks that `claude-toolkit refresh` generates `.claude/` and then takes the fast path

- **`.github/workflows/`**
  - `ci.yml`: typecheck, lint, tests, `check:pack` and `check:smoke` on every push and pull request
  - `publish.yml`: npm trusted publishing (OIDC) when a GitHub Release is published; prerelease versions go to the `next` dist-tag

- **`docs/`** — User-facing documentation (kept in the repo, not published to npm; the README links to it on GitHub)
  - `best-practices/`: TypeScript, SolidJS, and language-specific guides
  - `skills/`, `commands/`, `agents/`: Full reference docs for generated assets
  - `stacks/`: Stack-specific deep dives (e.g., protobuf-contracts.md)

### Key Concepts

**StackPack**: Each enabled stack contributes a `StackPack` (loaded from `stack.json`). A pack contains:

- Skill names to include in `.claude/skills/`
- Path → skill mappings: a folder, a file name or a glob (e.g., `src/components` → `ct-solidjs-patterns`, `wrangler.jsonc` → `ct-cloudflare-workers`)
- `hookOverrides` exists on the type but the generator never applies it and no stack sets it; hooks come from the project config only
- File extensions (descriptive since 0.18.0: the format hook matches .js/.jsx/.ts/.tsx/.mjs/.cjs/.mts/.cts regardless of stack)

**Idempotent generation**: The CLI is idempotent — running it twice with the same config produces identical output. This is critical for `claude-toolkit refresh`, which runs from consumers' `prepare` scripts and must not modify committed files. Specifically:

- `.claude/` is always **regenerated cleanly** (old entries removed, new ones written)
- `settings.json` is merged; the toolkit owns only `# claude-toolkit:`-marked hook entries and fills missing defaults (it also removes the unmarked entries 0.17 and earlier wrote). The user's other keys and hooks are kept, and two runs produce byte-identical output
- `claude-toolkit.config.ts` is **only created on first run**; later runs never edit it
- `biome.json` and `tsconfig.json` are **only scaffolded by bare runs, never overwritten** (`refresh` passes `scaffold: false`)
- the CLI **never edits the consumer's `package.json`**; it only prints the `prepare` hint

**Drift detection**: On every run, the toolkit compares configured stacks against detected stacks:

- If new stacks are detected but not in the config: suggest `--update`
- If config contains stacks no longer detected: warn but don't change config (user removes them manually)
- `--update` merges detected stacks into the config and regenerates in one step

**Nothing runs at install time**: shipped code (`bin/ src/ core/ stacks/ templates/`) must not use `child_process`, `process.env`, `Bun.spawn`, `Bun.$`, `execSync`, `execFile` or `eval(`, and `package.json` must not define `preinstall`/`install`/`postinstall`. `bun run check:pack` enforces both in CI and before every publish. Dev-only code that needs a shell lives in `scripts/` and `tests/`.

**Hook commands are allowlisted**: every config value placed into a hook command must pass `isAllowedHookCommand` (`src/hook-commands.ts`: the `HOOK_COMMAND_PATTERN` characters plus a first word that names a program, never `eval`/`exec`/`command`/`.`/`source`/`sh -c`) in `resolveConfig`, before anything is written, and branch names must pass `BRANCH_NAME_PATTERN`; an invalid value throws an error naming its field and value. Generated hooks are POSIX `sh`, read their input through `core/hooks/hook-input.cjs`, and always exit 0 (only the protected-branch guard blocks). Never interpolate an unvalidated value into a hook command.

**The branch guard judges the edited file's checkout**: `buildBranchGuard` reads `tool_input.file_path` through `hook-input.cjs path`, walks up to the nearest existing directory (a Write may create folders), and runs `git -C` there. `path` resolves `.` and `..` as text, as Claude Code's tools do, and the guard empties a path that still contains `..` (an older helper). A file symlink is judged where it lives, not where it points, and a file inside `.git/` passes because `git rev-parse --show-toplevel` fails there. A file outside any checkout passes, and so does an unborn branch unless `git.allowUnbornBranch` is `false`. When the helper prints nothing (no path, bad input, missing node), the guard judges the working directory, so a helper failure never lets every edit through.

**The tool guard predicts what the package manager will do, so it fails open**: `toolGuard` (`src/hook-commands.ts`) skips a hook silently, so every wrong "not installed" answer looks like success. `parseHookCommand` therefore reads only the `run`/`exec`/`x` forms of bun, bunx, npm, npx, pnpm and yarn with per-manager flag tables (a value-taking flag such as `--cwd`, `--filter` or `-p` must not be read as the tool); anything it does not recognise is guarded on its runner only, so the command runs and a failure reaches Claude. `npx`, `npm exec`, `bunx` and `bun x` download a missing package: never fail open for them and never accept a PATH fallback for `npx`/`npm exec`. `has-tool` looks in the command's own directory (`--cwd`, `-C`, `--prefix`) and the directories above it up to the checkout top, never above it. The PATH fallback accepts only an absolute `command -v` answer, because `command -v` also accepts builtins (`test`) and, in dash, any existing path. Add `has-tool` arguments only at the end: an older helper in the main checkout must keep working with newer hook text. Test hooks under every shell `Bun.which` finds (`sh`, `bash`, `dash`): CI runs dash, Windows and macOS run bash, and the two disagree about `command -v`.

**Comments are rare and short**: add a comment only where the code is not self-explanatory (a non-obvious reason, a tool quirk, a security constraint), in one short line where possible. Never restate a name, a type or what the next line does. This applies to tests too. The exception is configuration files (such as `templates/claude-toolkit.config.ts`): document each option there, briefly, since readers edit them without reading the code.

### Common Development Patterns

1. **Adding a new stack**:
   - Create `stacks/your-stack/` with `stack.json` and `skills/` (and `agents/` if the stack needs one)
   - Add the stack name to `src/types.ts` (`StackName` type)
   - Create a stack detector in `src/detect.ts` (check for a marker file or dependency)
   - Document in README.md (the Available Stacks table and the stack badge row at the top) and `docs/stacks/`

2. **Modifying core skills or hooks**:
   - Edit files in `core/skills/`, `core/rules/`, `core/hooks/`, `core/commands/`, or `core/agents/`
   - A new core skill also needs an entry in `CORE_SKILLS` (`src/generator.ts`), a rule in `templates/skill-rules.base.json`, a page in `docs/skills/`, and a line in `README.md` and `docs/README.md`
   - Run `bunx claude-toolkit` to regenerate `.claude/` and verify changes
   - Changes to core assets apply to all projects using the toolkit (on their next generation)

3. **Testing stack detection**:
   - The `detectStacks(projectDir)` function is exported from `src/index.ts`
   - Create a temporary project directory with the stack's marker files and test detection locally

4. **Versioning**:
   - Commit messages follow Conventional Commits (`feat:` → minor, `fix:`/`perf:` → patch, `feat!:` → major, capped to minor pre-1.0)
   - The bump lives inline in `.husky/post-commit` (a `node -e` script; there is no separate `.mjs`): it bumps `package.json`, prepends a `CHANGELOG.md` entry and amends the commit. It never bumps a prerelease version (`X.Y.Z-rc.N`)
   - Set exact versions (re-baselines, `X.Y.Z-rc.N`, finals) by hand and commit with `SKIP_POST_COMMIT=1`
   - Publishing: a GitHub **pre-release** publishes `X.Y.Z-rc.N` to the `next` dist-tag; a normal GitHub Release publishes to `latest` (`.github/workflows/publish.yml`, npm trusted publishing — no token secret)

### Configuration and Files to Track

- **Tracked** (in git):
  - `claude-toolkit.config.ts`: User's project-specific configuration
  - `CLAUDE.md`: This file — project-specific guidance for Claude Code
  - `src/`, `bin/`, `core/`, `stacks/`, `templates/`, `docs/`, `scripts/`, `tests/`, `.github/`
  - `package.json`, `tsconfig.json`, `biome.json`

- **Generated** (in `.gitignore`, not tracked):
  - `.claude/`: Generated configuration and skills (regenerated cleanly on every run; `settings.json` is merged)
  - `CLAUDE.local.md`: Local overrides of CLAUDE.md (user-specific)
  - `.planning/`: Planning and audit artifacts
