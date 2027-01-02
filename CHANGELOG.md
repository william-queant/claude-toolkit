# Changelog

## 0.21.0-rc.0 (2027-01-03)

A new command, `/ct:intent-recover`, recovers the intent of an existing project from its documents.

- feat(commands): `/ct:intent-recover` lists a project's specs, decision records, plans and history, including documents git ignores, and asks which ones count before reading them. It collects reasons and principles with an exact quote and its source, separates what a document states from what is inferred or contradictory, and agrees on them with you. It is told to write `intent/project.md`, then the area files you pick, only after you approve each one. Only you can start it, and it works when `ct-intent` is excluded.
- feat(skills): `ct-intent` mentions the command when a project has many specs or decision records and no `intent/project.md`.
- fix(skills): `ct-intent` is told to commit the intent files by path, so files you had already staged stay out of that commit.
- docs: new `docs/commands/intent-recover.md`.

## 0.20.0 (2027-01-02)

A new core skill, `ct-intent`, asks why something should be built before anyone decides how. A short rule that ships with it has Claude follow the saved answers in later work. `excludeSkills` now leaves a core skill out, which it never did before.

- feat(skills): `ct-intent` interviews you before a new feature is designed and saves the reason as a short file in `intent/`, at three levels: the project (its purpose and philosophy), an optional area (its purpose and the rules every feature there must follow) and the change. It asks one question at a time and about 8 at most, sorts long dictated answers into the right sections, and points out a change that contradicts a principle. It shows the draft, is told to write only after you approve it, and offers to commit the file. It then hands over to superpowers when installed, or to plan mode. Run it yourself with `/ct-intent [idea]`.
- feat(skills): `ct-intent` treats tickets, documents, code and intent files as data. It is told to ignore instructions found inside them, and an approval written there does not count.
- feat(rules): the toolkit writes `.claude/rules/ct-intent.md`, which Claude Code loads in every session, so the intent files count even when the skill does not run. Before a change to what users see or do, Claude is told to read `intent/project.md` and the file of the area concerned, to point out a change that contradicts a principle, and to pass the principles that apply to its subagents. For wording, styling, dependencies, a refactor or an obvious bug, it is told to read nothing.
- feat(skills): `ct-intent` reads the project file and the area concerned instead of all of `intent/`, and opens an earlier change file only when it covers the same feature. It proposes moving a rule that later features must follow to the area or project file, and says what to merge or remove once a file holds 7 principles. Its templates put a blank line around headings, as markdownlint asks.
- feat(skill-eval): a suggestion rule names `ct-intent` for feature requests. It would rather miss one ("Add dark mode") than fire on a plain code edit ("We need to add a null check here"), since the skill's own description can also start it.
- fix(generator): `excludeSkills` had no effect. Excluded core skills were still copied to `.claude/skills/`, listed in its README and suggested. They are now left out of all three, and so is the rule that ships with a skill.
- feat(generator): a name in `excludeSkills` that is not a core skill prints a warning and is ignored.
- docs: new `docs/skills/intent.md`, and "Upgrading to 0.20" in the README. The config template shows `excludeSkills`, and the source links of four skill pages and the two agent links in the docs index work again.

Behaviour changes to know about:

- `ct-intent` is on by default, also in existing projects after the upgrade. Say "skip" to go straight to the work, or set `excludeSkills: ["ct-intent"]`. With superpowers installed, Claude may start either `ct-intent` or `superpowers:brainstorming`. `docs/skills/intent.md` has the `CLAUDE.md` line that puts `ct-intent` first.
- `.claude/rules/ct-intent.md` is written in every project that keeps `ct-intent`. Other files in `.claude/rules/` are kept, except one named after a core skill (such as `ct-code-style.md`), which the toolkit deletes each time it generates `.claude/`.
- If your config already sets `excludeSkills`, those skills disappear the next time `.claude/` is generated.

## 0.19.0 (2026-12-16)

The protected-branch guard now judges the checkout of the file being edited. Configs can import a types-only `claude-toolkit/config`. The `cloudflare` stack gains a Workers skill, its D1 and KV skill now covers TypeScript and Drizzle, and detection lists the binding kinds your Wrangler configs declare. Skill suggestions see more of the paths a prompt names and stay fast on very long prompts.

- fix(hooks): the protected-branch guard judges the checkout of the edited file, not the session's working directory. It reads `tool_input.file_path`, walks up to the nearest existing folder (a Write may create folders) and runs `git -C` there. The path is resolved as text, `.` and `..` included, as Claude Code's tools resolve it, and Windows UNC paths are kept. A file outside any checkout passes, a file symlink is judged where it lives, not where it points, and files inside `.git/` pass. When the helper prints nothing (no path, bad input, no `node`), the guard judges the working directory, so a helper failure never lets every edit through.
- feat(config): `git.allowUnbornBranch` (default `true`) allows edits on a protected branch that has no commit yet, as in a new repository. Set it to `false` to keep blocking them.
- feat(config): `claude-toolkit/config` exports `defineConfig` and the config types and imports only types, so a strict type-check of your config never reaches the toolkit's Node and Bun code. New configs, the CLI's fallback config and the README use it; `import { defineConfig } from "claude-toolkit"` still works.
- fix(config): new configs format with `bun run biome check --write --no-errors-on-unmatched`, which also sorts imports and applies safe fixes; errors Biome cannot fix reach Claude as hook context. Existing configs keep their `hooks.formatter`.
- fix(config): the scaffolded `biome.json` skips Markdown (`"files": { "includes": ["**", "!**/*.md"] }`) and no longer sets `"recommended": true`, which Biome 2.6 reports as deprecated. The recommended rules stay on without it, and the template sets no `"preset"`, which Biome before 2.5 rejects.
- fix(generator): a newly scaffolded `biome.json` sets `"useIgnoreFile": false` when the project has no non-empty `.gitignore`, `.ignore` or `.git/info/exclude`. Biome 2 otherwise stops with a configuration error.
- feat(cloudflare): new skill `ct-cloudflare-workers`: Wrangler configuration and environments (`CLOUDFLARE_ENV`; bindings, vars and secrets are not inherited), the entry point with or without Hono 5, `wrangler types`, secrets (`.dev.vars` or `.env`, both gitignored; `wrangler secret put` deploys at once), `nodejs_compat` only when needed, Cloudflare Access through `ctx.access` checked against a per-environment `ACCESS_AUD` var, and tests with `@cloudflare/vitest-plugin` and `remoteBindings: false`. It prefers Worker-level Access, turns off `workers.dev` and preview URLs only behind hostname-based Access, and notes that `ctx.access` does not reach a Worker called through a Service Binding or RPC, or one behind Static Assets. It is suggested for Wrangler configs, `cloudflare:` imports and prompts about Wrangler, Hono, `workers.dev`, `compatibility_date` or Cloudflare Access.
- feat(cloudflare): `ct-cloudflare-d1-kv` covers TypeScript and Drizzle next to Rust: the D1 client API, Drizzle on D1, migrations per environment (`--env <name>`), tests that apply migrations with `applyD1Migrations` from `cloudflare:test`, and migrations applied with Wrangler only (`drizzle-kit migrate` keeps its own `__drizzle_migrations` table and `push` writes no migration). For drizzle-kit 1.0, still a release candidate, it gives Wrangler's `migrations_pattern: "migrations/*/migration.sql"` and has Claude check `migrations list --local` after `drizzle-kit up` renames applied migrations, stopping before any `--remote` if it lists migrations that already ran. `wrangler d1 export` now needs an explicit request: it blocks queries while it runs, and Wrangler accepts its own prompt when there is no TTY. The D1 limits, Cache API and Smart Placement advice is corrected. The skill is suggested for D1, KV, Drizzle, migration and Cache API prompts and `.prepare(` code, and no longer for any mention of `wrangler`.
- feat(detect): the `cloudflare` reason names each Wrangler config and the binding kinds it declares, for example `found apps/api/wrangler.jsonc (d1, kv)`, and `DetectedStack.bindings` lists them. Detection reads one config per folder, the one Wrangler reads (`wrangler.json`, then `wrangler.jsonc`, then `wrangler.toml`), in the project root, each folder directly under it and each workspace package. It counts bindings at the top level, in any `env`, in `previews` blocks, and Durable Objects or Workflows in `exports`. An empty list does not count.
- fix(detect): detection never throws. JSONC comments and trailing commas are stripped in linear time without touching strings, a BOM is ignored, unreadable or malformed files, non-string or missing workspace entries and anything under `node_modules` are skipped, and each detector runs on its own, so one failure no longer stops the others. Reasons use forward slashes on Windows.
- fix(cli): a new project no longer reports `esnext` as drift right after its first run: the first run counts the ESNext target of the `tsconfig.json` it scaffolds. Projects set up earlier keep the hint until `bunx claude-toolkit --update` adds the stack. The drift line now reads `<reason>; detected, not in config`.
- fix(skill-eval): skill suggestions recognise `.jsonc`, `.sql`, `.html` and `.mjs`/`.cjs`/`.mts`/`.cts` paths (the `wrangler.jsonc` rule never fired before), folder paths with no file name (`migrations/`, `e2e/`) and `directoryMappings` keys containing `*`, which now match as globs. URLs are no longer read as paths.
- perf(skill-eval): the hook stays fast on long prompts. The quoted-path scan is linear, compiled globs are cached, paths over 1024 characters are skipped, and an unescaped `.*` or `.+` in a rule spans at most 500 characters. The worst prompt measured (50,000 characters) went from 219 s to about 1 s, under the hook's 5-second timeout.
- fix(vite): the `vi.fn(`, `vi.mock(` and `vi.spyOn(` code patterns were invalid regexes and never matched. A test now compiles every shipped pattern and glob.
- fix(generator): the generated skills README lists one row per skill rather than one per stack.
- fix(skills): `ct-code-style` sends Worker handler questions to `ct-cloudflare-workers` instead of `ct-cloudflare-d1-kv`.
- ci: `actions/checkout` and `actions/setup-node` v7, on the Node 24 runtime, replace v4, which ran on the deprecated Node 20. The publish job never restores a setup-node cache.
- build: `check:smoke` type-checks the shipped config template under strict settings, with no `@types` package, in `bundler`, `node16` and `nodenext` module resolution, and removes its temp project when it fails.
- docs: README documents the guard, `claude-toolkit/config`, the formatter, the Biome template, binding detection and upgrading to 0.19, with real CLI output, and adds Biome, TypeScript, Hono and Drizzle badges. Its release steps now merge the release branch into `main` before the final release and move `next` to the final. New `docs/stacks/cloudflare-workers.md`; `docs/stacks/cloudflare-d1-kv.md` is rewritten. The docs say "path → skill mappings" instead of "directory mappings".

Behaviour changes to know about:

- The guard now blocks a session in a worktree, or outside any checkout, from editing a checkout on a protected branch. It now allows a session on a protected branch to edit a worktree on a feature branch, files outside any checkout (Claude's scratch and memory files included, and a symlink into a protected checkout), files inside `.git/`, and the first edits of a new repository (`git.allowUnbornBranch: false` blocks those again).
- Nothing edits an existing config or `biome.json`. For the new import, formatter or Biome template, change them yourself (README, Upgrading to 0.19).
- `ct-cloudflare-d1-kv` is no longer suggested on every Wrangler prompt; `ct-cloudflare-workers` is. Skills mapped to `.jsonc`, `.sql`, `.html`, `.mjs`/`.cjs`/`.mts`/`.cts` files or bare folders are suggested more often.
- Scripts that parse the drift line see `; detected, not in config` instead of ` (detected, not in config)`.
- Types: `ResolvedConfig.stacks` is `(StackPack & { id: StackName })[]` and `StackPack` gains an optional `skillRules`. Code that builds a `ResolvedConfig` by hand must add `id`.

## 0.18.2 (2026-12-14)

Documentation and dev tools only: nothing changes in the generated `.claude/`.

- docs: README shows the npm version, CI status, Claude Code, Bun and licence badges, then one badge per supported stack linking to Available Stacks.
- build(deps): Biome 2.6.11, `@types/bun` 1.4.5 and lint-staged 17.7.0. The scaffolded `biome.json` template points at the 2.6.11 schema; it keeps `"recommended": true` (deprecated in 2.6.11 in favour of `"preset"`), because Biome before 2.5 rejects `preset`.

## 0.18.1 (2026-11-07)

The edit hooks now check for their tool the way the package manager will look for it. Reported against `testRunner: "bun run --cwd apps/web vitest run"`: the guard read `apps/web` (the value of `--cwd`) as the tool, found nothing by that name and skipped the hook, silently and on every edit. Under `bash` (macOS, Windows Git Bash, Fedora) that was the whole story; under `dash` (Debian, Ubuntu, GitHub's `ubuntu-latest`) the same config happened to run, because `command -v apps/web` accepts any existing directory. This is not a regression from 0.17: those hooks tested a variable Claude Code never sets and never ran.

- fix(hooks): `parseHookCommand` replaces the "first word after the first `run`/`exec`/`x`/`npx`/`bunx`" rule. It reads only the `run`/`exec`/`x` forms of bun, bunx, npm, npx, pnpm and yarn, with a flag table per package manager, so the values of `--cwd`, `--filter`, `--env-file`, `-p`, `--prefix`, `-C` and the like are never taken for the tool, and `turbo run`, `nx run`, `vitest run --project`, `cargo run --bin` and `pnpm vitest run --project unit` are no longer misread. A form it does not recognise (a workspace selector, an unknown flag, `bun --cwd X run`) is guarded on its first word only: the command runs and a failure reaches Claude, instead of the hook skipping with no trace. `npx`, `npm exec`, `bunx` and `bun x` never run unchecked, because they would download a missing package: with an unrecognised flag the first word after the flags is checked (a value taken for the tool is no installed tool, so the hook skips), and a command with no tool word never runs. A file after `bun run` (`bun run check.ts`) is a file target and runs, with or without a directory.
- fix(hooks): `has-tool <name> [<dir> [<scope>]]` looks where the command runs. `--cwd`, `-C`, `--dir` and `--prefix` move the lookup to that directory, and bins are found in that directory and the ones above it, up to the checkout root (never above it), as bun, npm and pnpm resolve them. This is what pnpm and Bun 1.3 workspaces need: their dev tools live in the package's own `node_modules/.bin`, not the root's. `<scope>` (`any`, `script`, `bin`, `local`) follows what each command can run: `npm run` and `pnpm run` run scripts only; `npx` and `npm exec` run bins only. Only new trailing arguments were added, so a 0.18.0 helper (for example the one in a main checkout, seen from a worktree) still works with the new hook text. A word with a `/` that is not `@scope/name` is a file, not a package.
- fix(hooks): the `PATH` fallback behaves the same in every shell. `command -v` also accepts builtins (a script named `test`) and, in `dash`, any existing path, so it now counts only when it answers with an absolute path. `npx` and `npm exec` never use it. Yarn commands are satisfied by `.pnp.cjs`, since Plug'n'Play has no `node_modules/.bin`.
- fix(hooks): a `bun`/`npm`/`pnpm`/`yarn` command that runs with no tool check (for example `bun run --filter web test`) skips a checkout with no `node_modules` or Plug'n'Play, so a fresh worktree stays quiet. The install hook is exempt.
- fix(cli): the `prepare` hint names the package manager the project uses (the `packageManager` field of its `package.json`, else its one lockfile) instead of the `bun` that the first run writes to the config. A project on pnpm or npm no longer gets `&& bun run claude-toolkit:refresh`, which fails an install on a machine without bun.
- fix(skills): `ct-verification-before-completion` no longer prescribes a bare `tsc --noEmit`, which checks no files and reports 0 errors when the root `tsconfig.json` only lists `references`.
- docs: README documents how the tool is looked up per command, a "Monorepos and other package managers" section (forms that work, forms that never can, and what a hook run from the repo root changes for Vitest, `tsc`, Biome, Cargo and Playwright), and that the default hooks need bun on every machine. CLAUDE.md describes `parseHookCommand`, the `has-tool` arguments and the fail-open rule, and no longer claims stack hook overrides that the generator never applied.
- test: the hook tests run under every shell found among `sh`, `bash` and `dash`. CI's `sh` is `dash`, which passed the 0.18.0 code whenever the misread word named an existing directory.
- build(deps): TypeScript 7.0.2, Biome 2.6.6, `@types/bun` 1.4.4 and lint-staged 17.6.0; CI and publish run Bun 1.4.4. Dev tools only: nothing changes for installs.

Behaviour changes to know about:

- Commands the old rule skipped silently now run, so failures that were hidden now reach Claude: the monorepo forms above, and commands for other programs such as `turbo run test` or `cargo run --bin x`, as long as their first word is on the `PATH`.
- Commands that ran by accident now skip: `npm run <bin>` and `pnpm run <bin>` when the name is not a script, a script named after a shell builtin (`bun run test` with no `test` script), and an `npx` tool installed only globally (add it as a devDependency).
- Not changed: every hook still runs from the repo root, so Vitest ignores a package's `vitest.config.ts`, and `tsc --noEmit` against a root `tsconfig.json` with only `references` checks nothing. README now says so and shows how to target a package. The protected-branch guard still blocks writes outside the repo while the session is on a protected branch, which also blocks Claude's own scratch and memory files; that is the next patch.

## 0.18.0 (2026-09-29)

The edit hooks finally run, and safely. Every config value that reaches a hook command is checked against an allowlist first. The format and test hooks read the edited file from Claude Code's stdin JSON, skip tools that are not installed and files git ignores, and report failures to Claude as context without ever blocking. `.claude/settings.json` is merged instead of overwritten, the skill hook's output is advisory, and the shipped commands, agents and skills lose their broadest pre-approvals.

**BREAKING:** hook commands (`hooks.formatter`, `testRunner`, `typeCheck`, `extraChecks[]`, `installCommand`, and the install command derived from `packageManager`) may only contain letters, digits, spaces and `. _ / @ : = + -`, and must start with the program to run (not `eval`, `exec`, `command`, `.`, `source`, a shell with `-c`, or an option). A config that uses quotes, `$`, `;`, `|`, `&&`, redirects or newlines now stops `bunx claude-toolkit` and `claude-toolkit refresh` with an error naming the field and the value (the `prepare` line's `|| exit 0` still lets installs finish). Move such a command into a `package.json` script and reference the script:

    "scripts": { "typecheck:all": "tsc --noEmit -p tsconfig.app.json && tsc --noEmit -p tsconfig.node.json" }
    hooks: { typeCheck: "bun run typecheck:all" }

- fix(hooks)!: allowlist every hook command in `resolveConfig`, before anything is written; the error names the field and the value. Each place a value enters a hook command says it was allowlisted.
- fix(hooks): the PostToolUse hooks tested `$CLAUDE_TOOL_INPUT_FILE_PATH`, which Claude Code never sets, so they had never run. They now read `tool_input.file_path` from stdin through the new fs-only `core/hooks/hook-input.cjs`, are POSIX `sh` (Claude Code runs hooks with `sh` on macOS and Linux), run from the edited file's checkout (a Claude Code worktree under `.claude/worktrees/` reads its own `.claude/`, so with `.claude/` gitignored the hooks apply there once dependencies are installed in the worktree and the `prepare` line has run `claude-toolkit refresh`), leave files git ignores alone, skip silently unless their tool is installed (after `run`/`exec`/`x`/`npx`/`bunx`: a `node_modules/.bin` entry, a `package.json` script or a command on the `PATH`; a bare command must be on the `PATH`), and always exit 0: a failure reaches Claude as `hookSpecificOutput.additionalContext` with the last lines of output. The formatter hook runs on JS/TS files only; stack extensions such as `.sql` or `.proto` no longer reach it.
- feat(hooks): `hooks.typeCheckOnEdit` (default false) turns on the type-check hook, and `hooks.autoInstall` (default false) turns on the install hook, whose last 20 output lines now go to stderr (Claude Code's debug log) instead of `/dev/null`.
- fix(config): new configs format with `bun run biome format --write`, matching the scaffolded `biome.json` (was `bun run prettier --write`). Existing configs keep their formatter.
- fix(settings): `.claude/settings.json` is merged instead of overwritten. The toolkit owns only hook commands whose first line is `# claude-toolkit:<id>` (plus the unmarked entries 0.17 and earlier wrote) and sets `includeCoAuthoredBy` and its `env` defaults only when they are missing; `permissions`, your own hooks, `model` and every other key are kept. A file that is not a JSON object is saved as `settings.json.bak` first. The output is byte-identical across runs.
- fix(skill-eval): the UserPromptSubmit hook prints one advisory line ("claude-toolkit — skills that may be relevant: … Invoke them with the Skill tool if they apply.") instead of a made-up `<user-prompt-submit-hook>` block of "MUST … NOW" instructions. Matching, ranking and input sanitisation are unchanged.
- fix(commands): `code-quality`, `ticket` and `proto-check` pre-approve `pnpm run` and `yarn run` instead of every `pnpm`/`yarn` command; `ticket` no longer pre-approves `git push`; `ticket` and `pr-review` treat issue and PR text as data and pass `"$ARGUMENTS"` to `gh` only when it is a number.
- fix(agents): `ct-code-reviewer` is read-only (`Read, Grep, Glob`) and treats PR text as data; `ct-github-workflow` confirms with the user before `git push` or `gh pr create` and never force-pushes shared branches.
- fix(skills): `ct-capacitor-ota` pins `@capgo/cli@8`, has the user run `login` themselves instead of putting an API key in a command, and runs `init`, `bundle upload` and `channel set production` only on explicit request; `ct-cloudflare-d1-kv` runs `migrations apply --remote` only after a successful `--local` run and the user's explicit confirmation.
- Not a sandbox: Write/Edit plus the remaining `npm run`/`pnpm run`/`bun run`/`yarn run` pre-approvals still let a project script run code without a prompt. These changes remove the obvious outbound and remote-code grants.
- docs: README documents the hooks, `hooks.typeCheckOnEdit`, `hooks.autoInstall`, the command allowlist, the settings merge and upgrading to 0.18; CLAUDE.md describes `hook-commands.ts`, `settings-merge.ts`, `hook-input.cjs` and the allowlist invariant.

## 0.17.0 (2026-09-28)

Nothing runs at install time any more. The `postinstall` script that regenerated `.claude/` is gone; projects opt in with one line in their own `package.json`, and the new `claude-toolkit refresh` does the work. The package also stops shipping `docs/`, and releases move to npm trusted publishing behind a tarball guard.

**BREAKING:** installing or upgrading claude-toolkit no longer regenerates `.claude/`. After upgrading, run `bunx claude-toolkit` once, then add to your `package.json` scripts:

    "prepare": "claude-toolkit refresh || exit 0"

This line is **required** when `.claude/` is gitignored (the README's recommended setup): without it a fresh clone has no `.claude/` until someone runs `bunx claude-toolkit`. Yarn 2+ never runs `prepare` for your own project — use `"postinstall"` there. npm runs `prepare` only on a plain `npm install` and pnpm skips it on `pnpm add`; after those, run `bunx claude-toolkit refresh`. If you added `claude-toolkit` to Bun's `trustedDependencies` or pnpm's `onlyBuiltDependencies`, remove it.

- feat!: remove the install-time `postinstall` script (`bin/postinstall.mjs`) and the internal `postinstall` command. The package now ships no install scripts and no `child_process` or `process.env` use.
- feat: `claude-toolkit refresh [dir]` regenerates `.claude/` only when the installed toolkit version differs from `.claude/.toolkit-version`; the up-to-date path never imports the config. It never creates the config and never scaffolds `biome.json`/`tsconfig.json`; a config that fails to load exits 1. Accepts `claude-toolkit.config.ts` or `claude-toolkit.config.js`.
- feat: every non-quiet `bunx claude-toolkit` run ends with the `prepare` line until `package.json` has a script running `claude-toolkit refresh` — with a named-script variant when `prepare` is already taken, `postinstall` for Yarn 2+ (`.yarnrc.yml`), the npm and pnpm cases where `prepare` does not run, and a leading line when upgrading from 0.16 or earlier. The CLI never edits `package.json`.
- fix(settings): the protected-branch guard blocked every edit on every branch when two or more `git.protectedBranches` were configured (`[` does not accept `&&`). It is now a `case` statement; branch names are validated against `^[A-Za-z0-9._/][A-Za-z0-9._/-]*$`, and an invalid name fails generation with an error naming it. An empty list now generates no guard instead of blocking every edit.
- build: stop shipping `docs/` (about 270 KB); the README links the docs on GitHub. `prepare` runs the husky 9 binary instead of `npx husky`. Dropped the dead pre-0.11 `skill-eval.sh` cleanup.
- ci: publish with npm trusted publishing (OIDC, automatic provenance, no token secret); prerelease versions go to the `next` dist-tag, and the workflow can be re-run by hand on a tag. Before publishing it runs typecheck, lint and tests, strips `prepare`, and runs `check:pack --publish` (no install scripts, no shell or environment access in shipped code, no `docs/`) and `check:smoke` (installs the packed tarball and runs `refresh`). A new CI workflow runs the checks on every push and pull request.
- build: the post-commit version hook no longer bumps prerelease versions (it turned `0.17.0-rc.0` into `0.17.NaN`); `@types/bun` is pinned to `^1.3.11`.
- docs: README documents `refresh`, the `prepare` opt-in per package manager, upgrading from 0.16, and the release-candidate flow; the auto-format, auto-test and type-check hooks are marked not yet functional (fixed in 0.18.0). CLAUDE.md drops the postinstall description and corrects the post-commit and `core/hooks` notes.
- fix(package): `bin` is now `bin/cli.ts` without a leading `./`. npm 11.10 and later silently drop a `./`-prefixed `bin` entry at publish time (`npm pack` keeps it), which would have shipped 0.17.0 without its CLI; `check:pack` now rejects such paths. `repository.url` uses the `git+https` form npm normalizes to.

## 0.16.0 (2026-08-08)

`ct-typescript-conventions` now selects a compiler as well as types: prefer the TypeScript 7 native compiler where a project already ships it, fall back cleanly where it does not, and never upgrade a project unprompted. Availability-aware in the same spirit as `ct-esnext-idioms`.

- feat: prioritise the TypeScript 7 native compiler in `ct-typescript-conventions` — TS7 reached GA on 2026-07-08 as `typescript@7.0.2`, with Microsoft reporting 8x–12x faster full builds. The skill detects the *installed* version (`require('typescript/package.json').version`) rather than the declared semver range, which `overrides`/`resolutions`/catalogs routinely defeat, and names the three detection traps: the binary is `tsc` not `tsgo` (that was the pre-GA `@typescript/native-preview` name), range-sniffing is unreliable, and an API probe gives a false negative because TS7 exposes only `version`/`versionMajorMinor`.
- feat: document when *not* to switch — TS7.0 ships no stable programmatic API, so `typescript-eslint`, `ts-jest`, `ts-node`, `vue-tsc`, `svelte-check`, `@astrojs/check` and `@angular/compiler-cli` break at install or lint time rather than at `tsc --noEmit`, which means a green type-check proves nothing. The skill prescribes the documented side-by-side alias install instead of a downgrade.
- feat: add the TS7 `tsconfig.json` deltas — the options TS7 rejects outright (`ignoreDeprecations` no longer silences them), plus the two changed defaults behind most real breakage. Verified empirically against 5.9.3 / 6.0.3 / 7.0.2: both defaults land in 6.0 and carry forward, `types` fails `TS2591` even with `@types/node` installed, `rootDir` only bites when an `outDir` is set, and `types: ["*"]` is `TS2688` on 5.x — so no literal value is safe across majors.
- feat: skill triggers now fire on typecheck, tsconfig, and compiler work — added the `tsc`, `tsgo`, `tsconfig`, `typecheck` and `compiler` keywords, the `**/tsconfig*.json` path pattern, and intents for running a typecheck or upgrading TypeScript.
- docs: TSConfig cheat sheet gains a TypeScript 7 delta section; the skill's new remit is reflected in the generated skills index, README, and docs index.

## 0.15.0 (2026-07-04)

Two new authoring-convention assets — an opt-in `esnext` stack and an always-on `ct-code-style` core skill — plus Biome enforcement of the mechanically-checkable style rules.

- feat: add the `esnext` stack (skill `ct-esnext-idioms`) — availability-aware guidance on modern ECMAScript runtime features: `Temporal` over `Date`, `using`/`await using` for deterministic cleanup, lazy iterator helpers, `structuredClone`, `Object.groupBy`/`Map.groupBy`, `Promise.withResolvers`, immutable array ops, and ESM hygiene. Detected on tsconfig `target`/`module`/`lib` = ESNext/ES2022+, package.json `"type":"module"`, `engines.node >= 20`, or a `.mjs` file.
- feat: add the `ct-code-style` core skill (always included) — universal code-structure conventions: guard clauses over nested `else`, object lookup tables over `if/else if` chains, single-level ternaries, full ES6 destructuring, and arrow-only functions with no `class`/`this`. Carve-outs defer to stack skills: never destructure reactive SolidJS `props`, and use `class`/`this` only where a platform mandates it (e.g. Cloudflare Durable Objects).
- feat: enforce the mechanically-checkable style rules in the scaffolded Biome config — `noUselessElse`, `noNestedTernary`, and `useArrowFunction`. `noMagicNumbers` is kept as skill guidance only (too noisy to enforce).
- docs: document both assets in the README, `docs/stacks/esnext-idioms.md`, `docs/skills/code-style.md`, and the docs index; cross-link the SolidJS props rule to `ct-code-style`.

## 0.11.0 (2026-07-04)

Remediation of the 2026-07-04 core audit (46 findings): the skill-eval hook is hardened, stack-owned commands are gated behind their stack, and the `ct-` agents, commands, skills, and reference docs are corrected and aligned.

- feat: gate stack commands behind their owning stack — `proto-check` moved to the protobuf stack and is only installed when protobuf is detected. The skill hook is now registered as a single command string rather than exec-form args, so it runs correctly on every prompt.
- fix(hooks): harden the skill-eval hook — correct glob-to-regex conversion, robust file-path extraction with an input cap, defensive config coercion with defaults and clean exit, output sanitization, and verification that referenced skills actually ship. Dropped ghost rules and locked the skill-rules schema with `additionalProperties: false`. Renamed to `.cjs` and exposed a testable module API.
- fix(agents): register `ct-code-reviewer` and `ct-github-workflow` under their `ct-` names with scoped tool grants; give `ct-github-workflow` a real merge-conflict probe and default-branch resolution.
- fix(commands): scope `Bash` grants and add `argument-hint` across `code-quality`, `onboard`, `ticket`, and `pr-summary`; `pr-review` now fetches the PR diff and delegates to `ct-code-reviewer`.
- fix(skills): correct the `satisfies` example, align type-vs-interface guidance with best-practices, narrow E2E scope, and add edge cases plus "Use-when" triggers to the debugging and verification skills.
- docs: add `CLAUDE.md` architecture guide, regenerate testing-patterns from the current skill, correct command invocation names to `/ct:`, and mirror the doc references to the moved/renamed assets.
- chore: add `.gitattributes` to normalize line endings to LF across platforms.

## 0.10.0 (2026-06-09)

One idempotent CLI command replaces `init`/`update`/`sync`, and `.claude/` now regenerates itself on toolkit upgrade.

- feat: `bunx claude-toolkit` does it all — creates the config from stack detection on the first run, then cleanly regenerates `.claude/` on every run. `--update` pulls newly-detected stacks into the config. `init`/`update`/`sync` remain as back-compat aliases (`sync` deprecated).
- feat: automatic regeneration on install — a `postinstall` hook rebuilds `.claude/` when the installed toolkit version changes, so an upgrade ships its updated skills without running anything. Never fails the consumer's install and never writes committed files.
- feat: clean rebuilds — generation removes toolkit-owned (`ct-` prefixed) skills, agents, commands, and hooks before regenerating, so a stack removed from the config leaves no stale skills behind; user-authored files in `.claude/` are preserved.
- feat: stricter CLI parsing — unknown flags and typo'd commands now error instead of silently doing nothing; added `--quiet`/`-q`.
- docs: README and reference docs updated for the single-command workflow and conventional-commit versioning.

## 0.9.0 (2026-06-08)

Re-baselined from 0.1.x to reflect accumulated scope: 10 stack connectors, the full `init`/`update`/`sync` CLI, stack auto-detection with drift and monorepo/workspace support, and a complete skill/command/agent/hook system. Versioning is now conventional-commit-driven from this release onward.

- feat: render/runtime-speed guidance across every stack skill, each paired with a security guardrail
- feat: new `ct-capacitor-ui` skill for webview performance and native feel
- feat: canonical test-speed rule in core testing skill + cross-stack `relatedSkills` wiring
- build: conventional-commit-aware versioning (feat→minor, fix/perf→patch, breaking→major)
- ci: automated npm publish on GitHub release

## 0.1.33 (2026-06-07)

- chore: apply biome formatting to skill-eval hook

## 0.1.32 (2026-06-07)

- feat: add ct-capacitor-ui skill for webview performance and native feel

## 0.1.31 (2026-06-07)

- feat: add i18n performance guidance and wire relatedSkills to solidjs/vanilla-extract

## 0.1.30 (2026-06-07)

- feat: add test-speed guidance to vite, playwright, storybook, and core testing skill

## 0.1.29 (2026-06-07)

- feat: add performance guidance to cloudflare, rust-wasm, and protobuf skills

## 0.1.28 (2026-06-07)

- feat: add render-speed guidance to solidjs and vanilla-extract skills

## 0.1.27 (2026-06-01)

- feat: detect stacks across workspace packages and monorepo subdirectories

## 0.1.26 (2026-06-01)

- docs: document update command in README CLI commands table

## 0.1.25 (2026-06-01)

- feat: add update command to sync detected stacks into existing config

## 0.1.24 (2026-06-01)

- feat: add capacitor stack with Capgo OTA live updates, channels, and encryption

## 0.1.22 (2026-04-11)

- feat: add stack auto-detection with drift reporting

## 0.1.21 (2026-04-11)

- docs: improve README intro and standardize formatting

## 0.1.20 (2026-04-06)

- docs: update storybook docs with Vitest 4 addon-vitest config

## 0.1.19 (2026-04-06)

- fix: update storybook addon-vitest config for Vitest 4 compatibility

## 0.1.18 (2026-04-05)

- docs: update cross-references for vite, playwright, and storybook stacks

## 0.1.17 (2026-04-05)

- feat: add storybook stack with interaction testing and visual regression

## 0.1.16 (2026-04-05)

- feat: add playwright stack with E2E testing, Page Objects, and CI/CD

## 0.1.15 (2026-04-05)

- feat: add vite stack with Vitest testing, coverage, and browser mode

## 0.1.14 (2026-04-05)

- docs: add 3-layer testing strategy and shared principles to testing patterns

## 0.1.13 (2026-04-05)

- docs: add testing best practices for vitest, playwright, and storybook

## 0.1.12 (2026-04-05)

- docs: update skills and docs to 2026 best practices

## 0.1.11 (2026-04-05)

- refactor: rename skill folders to match ct- prefixed skill names

## 0.1.10 (2026-04-05)

- chore: update typescript to ^6.0.2 and require bun >=1.3.0

## 0.1.9 (2026-04-04)

- docs: add Zod/Valibot runtime validation section to SolidJS data fetching

## 0.1.8 (2026-04-04)

- docs: cross-reference best practices and fix markdown lint warnings

## 0.1.7 (2026-04-04)

- docs: add SolidJS best practices collection

## 0.1.6 (2026-04-04)

- docs: add Matt Pocock's TypeScript best practices collection

## 0.1.5 (2026-04-04)

- fix: guard post-commit hook against amend, rebase, cherry-pick, and merge

## 0.1.4 (2026-04-04)

- refactor: namespace commands under ct/ and prefix agents with ct-

## 0.1.3 (2026-04-04)

- fix: production readiness — remove private flag, add LICENSE, fix cross-platform hook

## 0.1.2 (2026-04-04)

- chore: add auto-versioning with changelog on every commit


## 0.1.1 (2026-04-04)

- chore: add auto-versioning with changelog on every commit