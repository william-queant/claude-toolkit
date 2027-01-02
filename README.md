# claude-toolkit

[![npm](https://img.shields.io/npm/v/claude-toolkit?logo=npm&logoColor=white&color=CB3837)](https://www.npmjs.com/package/claude-toolkit)
[![CI](https://img.shields.io/github/actions/workflow/status/william-queant/claude-toolkit/ci.yml?branch=main&logo=githubactions&logoColor=white&label=CI)](https://github.com/william-queant/claude-toolkit/actions/workflows/ci.yml)
[![Claude Code](https://img.shields.io/badge/Claude_Code-config-D97757?logo=claude&logoColor=white)](https://docs.anthropic.com/en/docs/claude-code)
[![Bun](https://img.shields.io/badge/Bun-runtime-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Biome](https://img.shields.io/badge/Biome-formatter-60A5FA?logo=biome&logoColor=white)](https://biomejs.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[![SolidJS](https://img.shields.io/badge/SolidJS-2C4F7C?logo=solid&logoColor=white)](#available-stacks)
[![Vite + Vitest](https://img.shields.io/badge/Vite_%2B_Vitest-9135FF?logo=vite&logoColor=white)](#available-stacks)
[![vanilla-extract](https://img.shields.io/badge/vanilla--extract-DB2777)](#available-stacks)
[![Rust WASM](https://img.shields.io/badge/Rust_WASM-654FF0?logo=webassembly&logoColor=white)](#available-stacks)
[![Protobuf](https://img.shields.io/badge/Protobuf-4285F4)](#available-stacks)
[![Cloudflare](https://img.shields.io/badge/Cloudflare_Workers_%2F_D1_%2F_KV-F38020?logo=cloudflare&logoColor=white)](#available-stacks)
[![Hono](https://img.shields.io/badge/Hono-E36002?logo=hono&logoColor=white)](#available-stacks)
[![Drizzle](https://img.shields.io/badge/Drizzle-C5F74F?logo=drizzle&logoColor=black)](#available-stacks)
[![typesafe-i18n](https://img.shields.io/badge/typesafe--i18n-26A69A)](#available-stacks)
[![Playwright](https://img.shields.io/badge/Playwright-2EAD33)](#available-stacks)
[![Storybook](https://img.shields.io/badge/Storybook-FF4785?logo=storybook&logoColor=white)](#available-stacks)
[![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?logo=capacitor&logoColor=white)](#available-stacks)
[![ESNext](https://img.shields.io/badge/ESNext-F7DF1E?logo=javascript&logoColor=black)](#available-stacks)

**claude-toolkit is a toolbox that Claude Code picks up and uses on its own — no prompting required, saving tokens and ensuring consistent behavior across your team.**

The toolkit auto-detects your tech stacks (SolidJS, Vite, Playwright, Cloudflare, etc.) and generates a `.claude/` directory that Claude Code automatically loads. Instead of every team member re-explaining project conventions, tooling, and patterns each session (burning tokens every time), Claude already knows — the knowledge is baked into the generated config. As your project evolves, the toolkit detects stack drift and suggests config updates to stay in sync.

This means any developer on your team gets the same Claude behavior for a given project, regardless of how they prompt. The toolkit is project-specific but team-consistent: Claude follows the same debugging methodology, the same testing patterns, and the same code quality standards for everyone.

Whether you're starting a new project from scratch or consolidating an existing one, the toolkit gives Claude immediate context about your stack and conventions — so it produces code that fits from day one, or aligns with what's already in place.

## Quick Start

```bash
# Install as a dev dependency
bun add -d claude-toolkit

# Generate .claude/ — creates the config from detection on the first run
bunx claude-toolkit
```

Then add one line to your `package.json` so `.claude/` is rebuilt after toolkit upgrades and on fresh clones. It is **required** when `.claude/` is gitignored (the setup recommended below):

```json
{
  "scripts": {
    "prepare": "claude-toolkit refresh || exit 0"
  }
}
```

claude-toolkit itself runs nothing at install time: this is your project's own script, and `|| exit 0` keeps installs working where bun is missing. If `prepare` is already taken, add `"claude-toolkit:refresh": "claude-toolkit refresh || exit 0"` and append `&& bun run claude-toolkit:refresh` (or `npm run`/`pnpm run`/`yarn run`) to your `prepare`. Until one of these is in place, `bunx claude-toolkit` prints the exact line for your project.

When your package manager runs it:

- **bun** runs `prepare` on `bun install`, `bun add` and `bun update`.
- **npm** runs it only on a plain `npm install`. After `npm install <pkg>` or `npm update`, run `bunx claude-toolkit refresh`.
- **pnpm** runs it on `pnpm install` and `pnpm update`, not on `pnpm add`. After `pnpm add`, run `bunx claude-toolkit refresh`.
- **Yarn 2+** never runs `prepare` for your own project. Use `"postinstall": "claude-toolkit refresh || exit 0"` instead; it runs whenever your dependencies change. If you publish the package, don't ship that `postinstall` — run `bunx claude-toolkit refresh` by hand instead.

## How It Works

1. Run `bunx claude-toolkit` — on the first run it creates a `claude-toolkit.config.ts` at your project root, pre-filled with the stacks it detects
2. It generates a `.claude/` directory with skills, rules, hooks, commands, and agents — regenerated cleanly each run, so stacks you remove leave no stale skills behind
3. Claude Code picks up the generated config automatically
4. After a toolkit upgrade, the `prepare` line from Quick Start runs `claude-toolkit refresh`, which rebuilds `.claude/` only when the installed version differs from the one that generated it. Nothing else runs at install time

```ts
import { defineConfig } from "claude-toolkit/config";

export default defineConfig({
  stacks: ["solidjs", "rust-wasm", "cloudflare", "protobuf"],
  packageManager: "bun",
  hooks: {
    formatter: "bun run biome check --write --no-errors-on-unmatched",
    testRunner: "bun run vitest run",
    typeCheck: "bun run tsc --noEmit",
    typeCheckOnEdit: true,
    extraChecks: ["cargo check --target wasm32-unknown-unknown"],
  },
  git: {
    branchPrefix: "feat",
    protectedBranches: ["main"],
  },
});
```

Import `defineConfig` from `claude-toolkit/config`: that entry imports types only, so your type-check never reaches the toolkit's Node and Bun code, even with `"types": []` or without `@types/node` and `@types/bun`. `import { defineConfig } from "claude-toolkit"` keeps working.

## CLI Commands

| Command                             | Description                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `bunx claude-toolkit`               | Create the config if missing, then (re)generate `.claude/`. Idempotent.                              |
| `bunx claude-toolkit --update`      | Same, and also add newly-detected stacks to your config                                              |
| `bunx claude-toolkit refresh [dir]` | Regenerate `.claude/` only if the toolkit version changed. Never creates the config or other files. |
| `bunx claude-toolkit help`          | Show available commands                                                                              |

Aliases (back-compat): `init` is a friendly name for the bare command, `update` equals `--update`, and `sync` is deprecated — use the bare command. `refresh` is what your `prepare` script runs: with no config it prints one setup line and exits 0, a config that fails to load exits 1, and `--quiet` silences it.

## Stack Auto-Detection

The toolkit detects which stacks your project uses by scanning `package.json` dependencies, config files, and project structure.

**First run** (no config yet) — detected stacks are pre-filled into a new config:

```text
Detected stacks:
  solidjs    — found solid-js in root package.json
  vite       — found vite.config.ts
  cloudflare — found wrangler.jsonc (d1, kv)
  esnext     — found ESNext target in the tsconfig.json this run scaffolds
Created claude-toolkit.config.ts
  Scaffolded biome.json
  Scaffolded tsconfig.json
Generated .claude/ with 4 stack(s) and 6 core skills
Done.
```

For `cloudflare`, the reason lists the Wrangler config of the project root, of each folder directly under it and of each workspace package (where a folder has several, the one Wrangler reads: `wrangler.json`, then `wrangler.jsonc`, then `wrangler.toml`), followed by the binding kinds they declare at the top level, in any environment, in a `previews` block, or as a Durable Object or Workflow in `exports`: `d1`, `kv`, `r2`, `queues`, `workflows`, `ai`, `hyperdrive`, `durable-objects`, `send-email`. An empty binding list does not count.

**Later runs** (config exists) — `bunx claude-toolkit` regenerates `.claude/` and reports drift between your config and what it detects, but never edits the config:

```text
Stack drift detected:
  + playwright — found @playwright/test in root package.json; detected, not in config
  - rust-wasm — in config, not detected

Run "bunx claude-toolkit --update" to add detected stacks to your config.
```

**Pulling in new stacks** — `bunx claude-toolkit --update` adds any newly-detected stacks to your config and regenerates in one step (use it when you add a stack, e.g. Capacitor):

```text
Adding newly detected stacks to config:
  + capacitor — found @capacitor/core in root package.json
Updated claude-toolkit.config.ts
  Skipped biome.json (already exists)
  Skipped tsconfig.json (already exists)
Generated .claude/ with 5 stack(s) and 6 core skills
Done.
```

Stacks in your config that are no longer detected are reported but left unchanged (remove them manually if intended).

**Keeping `.claude/` in sync** — `claude-toolkit refresh` compares the installed toolkit version with `.claude/.toolkit-version` and regenerates only when they differ; when they match it returns without loading your config. It never creates the config and never scaffolds `biome.json`/`tsconfig.json`. Run it from your `prepare` script (see Quick Start).

## Available Stacks

| Stack             | Skills Added                                                       |
| ----------------- | ------------------------------------------------------------------ |
| `solidjs`         | SolidJS reactivity, signals, components                            |
| `vite`            | Vite build config, plugins, Vitest testing, coverage, browser mode |
| `vanilla-extract` | Type-safe CSS, sprinkles, recipes, themes                          |
| `rust-wasm`       | Rust WASM for Cloudflare Workers                                   |
| `protobuf`        | Protocol Buffers, code generation, contracts                       |
| `cloudflare`      | Workers (Wrangler config, types, secrets, environments, Access); D1 with SQL or Drizzle; KV cache |
| `i18n-typesafe`   | typesafe-i18n internationalization                                 |
| `playwright`      | Playwright E2E testing, Page Objects, fixtures, CI/CD              |
| `storybook`       | Storybook interaction testing, CSF 3, visual regression            |
| `capacitor`       | Capacitor 8 runtime, Capgo OTA, channels; webview UI & native feel |
| `esnext`          | Modern ECMAScript idioms — Temporal, iterator helpers, `using`, structuredClone |

## Core Features

- **Skill Evaluation Engine** — Analyzes prompts and suggests relevant skills
- **Main Branch Protection** — Blocks edits to a checkout that is on a protected branch
- **Auto-formatting** — Formats each JS/TS file Claude edits with `hooks.formatter` (Biome by default)
- **Auto-testing** — Runs `hooks.testRunner` on a test file when Claude edits it
- **Type checking** — Opt in with `hooks.typeCheckOnEdit: true` to run `hooks.typeCheck` after each TypeScript edit

### Core Skills

- `ct-intent` — Why before how: a short interview before a new feature, saved as an [intent file](https://github.com/william-queant/claude-toolkit/blob/main/docs/skills/intent.md). Comes with a short rule in `.claude/rules/` that has Claude follow those files in later work
- `ct-systematic-debugging` — Four-phase debugging methodology
- `ct-testing-patterns` — TDD workflow and patterns
- `ct-typescript-conventions` — TypeScript strict mode best practices, and preferring the TS7 native compiler where available
- `ct-verification-before-completion` — Evidence-based completion claims
- `ct-code-style` — Code structure & style: guard clauses, lookup tables, no magic values

Leave any of them out with `excludeSkills: ["<skill name>"]` in your config.

### Core Commands

- `/ct:code-quality` — Run lint, typecheck, format checks
- `/ct:pr-review` — Review a PR using project standards
- `/ct:pr-summary` — Generate PR summary from branch
- `/ct:onboard` — Onboard yourself to a codebase area
- `/ct:ticket` — Work end-to-end on a ticket
- `/ct:intent-recover` — Recover the [intent files](https://github.com/william-queant/claude-toolkit/blob/main/docs/commands/intent-recover.md) of an existing project from its documents
- `/ct:proto-check` — Validate protobuf definitions

### Core Agents

- `ct-code-reviewer` — Senior code reviewer (Opus)
- `ct-github-workflow` — Git workflow assistant (Sonnet)

## Hooks

The generated `.claude/settings.json` registers these hooks. Each command is plain POSIX `sh` (Claude Code runs hooks with `sh` on macOS and Linux and with Git Bash on Windows) and needs `node` on the `PATH`. Windows without Git Bash, where Claude Code falls back to PowerShell, is not supported.

| Hook               | Runs when Claude…                                          | Config                                             | Default                        |
| ------------------ | ---------------------------------------------------------- | -------------------------------------------------- | ------------------------------ |
| Skill suggestions  | receives a prompt                                          | always on                                          | on                             |
| Protected branches | edits a file whose checkout is on a protected branch — the edit is blocked | `git.protectedBranches`, `git.allowUnbornBranch` | `["main"]` |
| Format             | edits a `.js .jsx .ts .tsx .mjs .cjs .mts .cts` file       | `hooks.formatter`                                  | `bun run biome check --write --no-errors-on-unmatched` |
| Test               | edits a `*.test.*` or `*.spec.*` file (js/jsx/ts/tsx)      | `hooks.testRunner` (runs that file)                | `bun run vitest run`           |
| Type-check         | edits a `.ts .tsx .mts .cts` file                          | `hooks.typeCheck` + `hooks.typeCheckOnEdit: true`  | off                            |
| Extra checks       | edits a `.rs` file                                         | `hooks.extraChecks`                                | none                           |
| Install            | edits `package.json`                                       | `hooks.installCommand` + `hooks.autoInstall: true` | off                            |

- **The protected-branch guard judges the edited file's checkout.** It blocks an Edit, MultiEdit or Write when the file's checkout (the main checkout or a worktree) is on a protected branch. A file outside any git checkout, such as Claude's scratch and memory files, is never blocked, and neither is a branch with no commit yet (a new repository) unless you set `git.allowUnbornBranch: false`. A Write into a folder that does not exist yet is judged by its nearest existing parent. When the hook cannot read the file path, it judges the working directory. It resolves `.` and `..` in the path as text, as Claude Code's tools do, before looking for the checkout.
- **The other hooks never block.** The format, test, type-check, extra-check and install hooks always exit 0. When a command fails, Claude gets the last lines of its output as context next to the edit and decides what to do. The install hook also writes the last 20 lines of its output to Claude Code's debug log (`claude --debug-file <path>`).
- **The default formatter also fixes and lints.** `biome check --write` applies the safe fixes your Biome config enables (with the scaffolded `biome.json`: `let` → `const`, a useless `else` removed, function expressions → arrow functions, imports sorted). An error-level lint diagnostic that no safe fix removes makes it fail, so Claude gets it as a format hook failure (`claude-toolkit format hook: … failed for <file>`). For formatting only, set `hooks.formatter` to `bun run biome format --write --no-errors-on-unmatched`.
- **They skip missing tools and ignored files.** A hook does nothing, and prints nothing, unless its command can run: its first word must be on Claude Code's `PATH` (the defaults need `bun`), and a `bun`, `bunx`, `npm`, `npx`, `pnpm` or `yarn` command must find its tool where that command looks for it, as [Monorepos and other package managers](#monorepos-and-other-package-managers) spells out. A bare command (e.g. `tsc --noEmit`) is looked up on the `PATH` only — use `bun run tsc --noEmit`. The lookup starts in the edited file's checkout. In a Claude Code worktree (under `.claude/worktrees/`), Claude Code reads the worktree's own `.claude/`. With `.claude/` gitignored, a fresh worktree has none, so the toolkit's hooks, skills, commands and permission rules only apply there after you install dependencies in the worktree. That install provides the tools the hooks look for, and the `prepare` line then runs `claude-toolkit refresh` to generate the worktree's `.claude/`. The default formatter stays silent until Biome is installed. Files that git ignores (build output, dependencies) are skipped too. The default formatter passes `--no-errors-on-unmatched`, so an edit to a file your `biome.json` excludes is not reported as a failure: keep that flag in your own Biome command.
- **Commands are allowlisted.** A hook command may only contain letters, digits, spaces and `. _ / @ : = + -`, and must start with the program to run (not `eval`, `exec`, `command`, `.`, `source`, a shell with `-c`, or an option). Anything else — quotes, `$`, `;`, `|`, `&&`, redirects, newlines — stops `bunx claude-toolkit` and `claude-toolkit refresh` with an error naming the field and the value. Put such a command in a `package.json` script and reference the script:

  ```json
  { "scripts": { "typecheck:all": "tsc --noEmit -p tsconfig.app.json && tsc --noEmit -p tsconfig.node.json" } }
  ```

  ```ts
  hooks: { typeCheck: "bun run typecheck:all", typeCheckOnEdit: true },
  ```

- **`settings.json` is merged, not overwritten.** The toolkit owns only hook entries whose command starts with `# claude-toolkit:` (and the unmarked entries that 0.17 and earlier wrote), and it sets `includeCoAuthoredBy` and its `env` defaults only when they are missing. Your `permissions` (including `deny` rules), your own hooks, `model` and every other key survive regeneration. A `settings.json` that is not a JSON object is saved as `settings.json.bak` before a new one is written.

### Monorepos and other package managers

Every hook runs from the root of the edited file's checkout, and the format and test commands get the edited file's path appended. A `bun`, `bunx`, `npm`, `npx`, `pnpm` or `yarn` command is checked for its tool before it runs, where that command would look for it:

| Command                                                          | The tool must be…                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `bun run <tool>`                                                 | a `package.json` script, a `node_modules/.bin` entry, or a command on the `PATH`          |
| `bun x <tool>`, `bunx <tool>`, `pnpm exec <tool>`, `yarn exec <tool>` | a `node_modules/.bin` entry, or a command on the `PATH`                               |
| `npm run <script>`, `pnpm run <script>`                          | a `package.json` script                                                                    |
| `npx <tool>`, `npm exec <tool>`                                  | a `node_modules/.bin` entry. A tool installed only globally is skipped: `npx` would download a missing package, so add the tool as a devDependency |
| `yarn run <tool>`                                                | a script or a `node_modules/.bin` entry                                                    |

Yarn Plug'n'Play has no `node_modules`, so a `yarn run` or `yarn exec` check is satisfied by the presence of `.pnp.cjs`. Scripts are read from the directory the command runs in; `.bin` entries are looked up there and in the directories above it, up to the checkout root. `--cwd` (bun, Yarn), `-C` or `--dir` (pnpm) and `--prefix` or `-C` (npm) move the command to another directory, and the lookup follows. In a pnpm workspace, and in a new Bun 1.3 workspace, a package's dev tools live in the package's own `node_modules/.bin`, not the root's, so target the package:

```ts
hooks: {
  testRunner: "bun run --cwd apps/web vitest run",
  formatter: "pnpm -C apps/web exec biome check --write --no-errors-on-unmatched",
  typeCheck: "npm --prefix apps/web run typecheck",
},
```

Any other command runs with only its first word checked: `cargo check`, `turbo run test`, `nx run web:test`, and the forms that select workspaces (`--filter`, `-F`, `-w`, `--workspace`, `pnpm -r`, `yarn workspace`). Such a hook runs and reports failures to Claude instead of skipping. It still waits until the checkout has a `node_modules` folder (or Plug'n'Play), so a fresh worktree stays quiet. A file after `bun run` (`bun run check.ts`, `bun run scripts/fmt.mjs`) is run the same way. `npx`, `npm exec`, `bunx` and `bun x` are the exception, because they download a missing package: with a flag the toolkit does not know, the hook checks the first word after the flags and skips when that is not an installed tool, and with no tool word at all it never runs.

To run a package's tests for every test file in the repo, point the hook at a script in the root `package.json`, called with your package manager. `--passWithNoTests` keeps edits to other packages' tests quiet:

```json
{ "scripts": { "test:file": "bun run --cwd apps/web vitest run --passWithNoTests" } }
```

```ts
hooks: { testRunner: "bun run test:file" },
```

Forms that do not work, whatever the toolkit does:

- `bun --cwd apps/web run …` prints bun's usage and exits 0 without running anything. Put the flag after `run`.
- `bun run --filter web vitest run` fails: bun's `--filter` runs scripts only, so use `bun run --filter web test`.
- `pnpm -C apps/web vitest run` and `pnpm --filter web vitest run` need `exec` (`pnpm -C apps/web exec vitest run`).
- A script that does `cd apps/web && vitest run` fails where the tool is installed only in the package.

Running from the root also changes what the tools see:

- **Vitest** ignores a package's `vitest.config.ts` when run from the root, so passing tests can be reported as failures. Target the package as above, or define `test.projects` at the root.
- **`tsc --noEmit`** checks nothing, and exits 0, when the root `tsconfig.json` only lists `references` (most Vite templates). Use `tsc -b --noEmit` and gitignore the `.tsbuildinfo` files it writes.
- **Biome** reads the nearest `biome.json`; a nested one needs `"root": false` or every file under it fails.
- **Cargo** looks for `Cargo.toml` at the root: use `cargo check --manifest-path worker/Cargo.toml` when the crate is in a subfolder.
- **Playwright** `*.spec.ts` files match the test hook, which runs the test command on them. Keep the test command away from them or exclude them in its config.
- **Machines without bun** skip every default hook, and cannot run `bunx claude-toolkit`. Everything that must work for the whole team needs bun, or hook commands written for your package manager.

## Project Setup

Add `.claude/` to your `.gitignore` (it's generated, not tracked):

```gitignore
# Claude Code (generated by claude-toolkit)
.claude/
CLAUDE.local.md
```

With `.claude/` gitignored, a fresh clone has no `.claude/` until something generates it, so the `prepare` line from Quick Start is **required** in this setup.

Track the config file, CLAUDE.md and the intent files, if you use `ct-intent`:

```
claude-toolkit.config.ts  # tracked — your project's Claude config
CLAUDE.md                 # tracked — project-specific documentation
intent/                   # tracked — why the project and its features exist
```

## Upgrading from 0.16 or earlier

0.17.0 removed the install-time `postinstall` script: installing or upgrading claude-toolkit no longer runs anything. After upgrading:

1. Run `bunx claude-toolkit` once to regenerate `.claude/`.
2. Add `"prepare": "claude-toolkit refresh || exit 0"` to your `package.json` scripts (the CLI prints the exact line for your project, including the Yarn 2+ and existing-`prepare` variants).
3. If you added `claude-toolkit` to Bun's `trustedDependencies` or pnpm's `onlyBuiltDependencies` so its install script could run, remove it — there is no install script any more.

## Upgrading to 0.18

- **Hook commands are allowlisted.** If `bunx claude-toolkit` now stops with `Invalid hooks.<field> in the claude-toolkit config`, move that command into a `package.json` script and reference it as `bun run <script>` (see [Hooks](#hooks)).
- **The edit hooks now run.** The format and test hooks never fired before 0.18.0 (they read an environment variable Claude Code does not set). They now run after Claude's edits, but only when their tool is installed. Type-check on edit and auto-install are off unless you set `hooks.typeCheckOnEdit` or `hooks.autoInstall`.
- **New configs format with Biome.** Existing configs keep their `formatter`; a Prettier formatter keeps working when Prettier is installed.
- **Your `settings.json` changes now survive regeneration** (see [Hooks](#hooks)).

## Upgrading to 0.19

- **The protected-branch guard judges the edited file's checkout, not the session's.** A session in the main checkout can now edit a worktree on a feature branch, and a session in a worktree or outside any checkout can no longer edit a checkout that is on a protected branch. Edits outside any git checkout are now allowed, including through a file symlink that points into a protected checkout (the guard judges a symlink where it lives), and so are files inside `.git/` and edits on a branch with no commit yet. Set `git.allowUnbornBranch: false` to keep blocking a new repository's first edits.
- **Import from `claude-toolkit/config`.** The toolkit never edits an existing config, so change `import { defineConfig } from "claude-toolkit"` yourself if your type-check reports errors from the toolkit's source. The old import keeps working.
- **New configs format with `bun run biome check --write --no-errors-on-unmatched`.** It also sorts imports and applies safe fixes. Existing configs keep their `hooks.formatter`.
- **Newly scaffolded `biome.json` files skip Markdown and no longer set `"recommended": true`**, which Biome 2.6 reports as deprecated (the recommended rules stay on without it). An existing `biome.json` is never overwritten: add `"files": { "includes": ["**", "!**/*.md"] }` yourself if Biome reformats your Markdown, and delete the `recommended` line if Biome warns about it.
- **A newly scaffolded `biome.json` sets `"useIgnoreFile": false` when the project has no ignore file** (`.gitignore`, `.ignore`, or the `.git/info/exclude` that `git init` writes): Biome 2 otherwise stops with a configuration error. Set it to `true` once you add a `.gitignore`.
- **The `cloudflare` stack has a second skill**, `ct-cloudflare-workers`, and `ct-cloudflare-d1-kv` now covers TypeScript and Drizzle. Run `bunx claude-toolkit` (or let `refresh` run) to get both. Detection now also lists the binding kinds your Wrangler configs declare (see [Stack Auto-Detection](#stack-auto-detection)).
- **Skill suggestions see more of the paths in your prompt**: `.jsonc`, `.sql`, `.html` and `.mjs`/`.cjs`/`.mts`/`.cts` files, folder paths without a file name (`migrations/`), and `directoryMappings` keys containing `*`, which now match as globs.
- **Projects set up with 0.18 or earlier still report `esnext` as drift**: the `tsconfig.json` their first run scaffolded targets ESNext, and 0.19 never edits an existing config. Run `bunx claude-toolkit --update` once to add the stack and its `ct-esnext-idioms` skill.

## Upgrading to 0.20

- **A new core skill, `ct-intent`, is on by default.** When you ask for something new, Claude may first ask why you need it, one question at a time, then save the answer in `intent/` once you approve the draft. Say "skip" to go straight to the work. To turn it off, add `excludeSkills: ["ct-intent"]` to your config and run `bunx claude-toolkit`.
- **If you use [superpowers](https://github.com/obra/superpowers)**, its `brainstorming` skill answers to the same requests, and Claude may start either one. The [`ct-intent` page](https://github.com/william-queant/claude-toolkit/blob/main/docs/skills/intent.md#choosing-between-ct-intent-and-superpowers-brainstorming) has the `CLAUDE.md` line that puts `ct-intent` first.
- **The toolkit now writes one rule, `.claude/rules/ct-intent.md`**, which Claude Code loads in every session. It tells Claude to read the intent files before changing what users see or do, and to skip them for trivial changes. Your own files in `.claude/rules/` are kept, unless one is named after a core skill (`ct-intent.md`, `ct-code-style.md`…). Excluding `ct-intent` removes the rule.
- **`excludeSkills` now works.** Up to 0.19 the option had no effect. If your config already sets it, those skills leave `.claude/` the next time it is generated. A name that is not a core skill prints a warning and is ignored.

## Documentation

Full reference documentation for all skills, commands, and agents lives in the [`docs/` directory on GitHub](https://github.com/william-queant/claude-toolkit/blob/main/docs/README.md). It is not included in the npm package.

## Versioning

Version bumps are derived from your commit messages (Conventional Commits) by a post-commit hook, and `CHANGELOG.md` is updated automatically:

- `feat:` → minor · `fix:` / `perf:` → patch · `feat!:` / `BREAKING CHANGE` → major (capped to minor while pre-1.0)
- `docs:` / `chore:` / `refactor:` / `style:` / `test:` / `ci:` / `build:` → no version change

To set an exact version deliberately (a re-baseline, a release candidate, or `1.0.0`), edit `package.json` and the `CHANGELOG.md` entry, then commit with `SKIP_POST_COMMIT=1` so the hook doesn't re-bump. While `package.json` holds a prerelease version (for example `0.17.0-rc.0`), the hook never bumps.

Releases go through a release candidate:

1. On the release branch, set `X.Y.0-rc.N`, commit with `SKIP_POST_COMMIT=1`, push, and publish a GitHub **pre-release** for tag `vX.Y.0-rc.N` on that commit. `.github/workflows/publish.yml` publishes it to the `next` dist-tag.
2. Verify the published candidate; fix and cut `rc.N+1` if needed.
3. Set `X.Y.0` on the branch, commit with `SKIP_POST_COMMIT=1`, and merge the branch into `main`.
4. Publish a normal GitHub Release for `vX.Y.0` from `main`. It goes to `latest`. Releasing from `main` keeps the README's links to `docs/` on GitHub in step with the published version.
5. Point `next` at the final, so `@next` never installs an older version than `latest`: `npm dist-tag add claude-toolkit@X.Y.0 next`. The publish workflow only runs `npm publish`, so run this yourself, logged in to npm.

Publishing uses npm trusted publishing (OIDC): there is no npm token secret, and provenance is automatic. Before publishing, the workflow runs typecheck, lint and tests, strips the dev-only `prepare` script, then runs `bun run check:pack --publish` (no install scripts, no shell or environment access in shipped code, no `docs/`) and `bun run check:smoke` (packs, installs into a temp project, type-checks the config template and runs `claude-toolkit refresh`). `.github/workflows/ci.yml` runs typecheck, lint, tests, `check:pack` and `check:smoke` on every push and pull request.

## Development

```bash
git clone https://github.com/william-queant/claude-toolkit.git
cd claude-toolkit
bun install
bun test               # test suite
bun run check:pack     # tarball guard
bun run check:smoke    # pack, install into a temp project, type-check the config template, run refresh
```

### Trying a local change in another project

Keep the npm release in the project's `devDependencies`, and link your clone over it:

```bash
cd claude-toolkit && bun link                  # once: register the clone
cd ../my-project && bun link claude-toolkit    # after every install, without --save
bunx claude-toolkit                            # the bare command: refresh skips while the version is unchanged
```

- Never use `bun link --save`: it writes a `link:` dependency into `package.json`, and `bun install` then fails in CI and in fresh clones, where the link does not exist.
- An install puts the npm release back, so link again after `bun install`.
- With Bun's isolated linker the link has two hops: the project's `node_modules/claude-toolkit` points at the global link, which points at the clone.
