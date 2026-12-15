import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generate } from "../src/generator.ts";
import type { ClaudeToolkitConfig, GitConfig } from "../src/types.ts";

// Debian and Ubuntu run hooks with dash, macOS and Git Bash with bash. System32's bash.exe is WSL.
const SHELLS = ["sh", "bash", "dash"]
	.map((name) => [name, Bun.which(name)] as const)
	.filter(
		(entry): entry is readonly [string, string] => entry[1] !== null && !/system32/i.test(entry[1]),
	);
const git = Bun.which("git");
const canRunGuard = SHELLS.length > 0 && git !== null && Bun.which("node") !== null;
// Never let an outer git hook's environment redirect these commands to the real repo.
const env: Record<string, string | undefined> = { ...process.env };
for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[key];
// Each case spawns node and git several times per shell, which is slow on Windows.
const SLOW = 30_000;

const BLOCK = `echo '{"block": true, "message": "Cannot edit files on a protected branch. Create a feature branch first."}' >&2; exit 2;;`;

interface Settings {
	hooks: { PreToolUse?: Array<{ matcher: string; hooks: Array<{ command: string }> }> };
}

async function withRoot<T>(body: (root: string) => Promise<T>): Promise<T> {
	const root = await mkdtemp(join(tmpdir(), "ct-guard-"));
	try {
		return await body(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

async function settingsIn(dir: string, gitConfig?: GitConfig): Promise<Settings> {
	const config: ClaudeToolkitConfig = { stacks: [], packageManager: "bun" };
	if (gitConfig) config.git = gitConfig;
	await generate(dir, config, { quiet: true, scaffold: false });
	return JSON.parse(await readFile(join(dir, ".claude", "settings.json"), "utf8"));
}

async function guardIn(dir: string, gitConfig?: GitConfig): Promise<string> {
	const command = (await settingsIn(dir, gitConfig)).hooks.PreToolUse?.[0]?.hooks[0]?.command;
	if (!command) throw new Error("no PreToolUse guard generated");
	return command;
}

function runGit(cwd: string, args: string[]): void {
	const r = Bun.spawnSync(
		[
			git as string,
			"-c",
			"user.email=t@t",
			"-c",
			"user.name=t",
			"-c",
			"commit.gpgsign=false",
			"-c",
			"core.hooksPath=",
			...args,
		],
		{ cwd, env, stdout: "pipe", stderr: "pipe" },
	);
	if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
}

async function makeRepo(dir: string, branch: string, { unborn = false } = {}): Promise<string> {
	await mkdir(dir, { recursive: true });
	runGit(dir, ["init", "-q"]);
	runGit(dir, ["symbolic-ref", "HEAD", `refs/heads/${branch}`]);
	if (unborn) return dir;
	await writeFile(join(dir, "README.md"), "x\n");
	runGit(dir, ["add", "README.md"]);
	runGit(dir, ["commit", "-qm", "init"]);
	return dir;
}

/** A main checkout on main with a Claude Code worktree on feat/x under .claude/worktrees/. */
async function checkoutWithWorktree(root: string): Promise<{ project: string; tree: string }> {
	const project = await makeRepo(join(root, "project"), "main");
	const tree = join(project, ".claude", "worktrees", "feat");
	runGit(project, ["worktree", "add", "-q", "-b", "feat/x", tree]);
	return { project, tree };
}

const editOf = (file: string) =>
	JSON.stringify({ tool_name: "Write", tool_input: { file_path: file } });

const everyShell = (code: number) => Object.fromEntries(SHELLS.map(([name]) => [name, code]));

/** Runs the guard like Claude Code (sh -c, stdin, CLAUDE_PROJECT_DIR); git never looks above root. */
async function guardRunner(root: string, project: string, gitConfig?: GitConfig) {
	const command = await guardIn(project, gitConfig);
	return (cwd: string, stdin: string) =>
		Object.fromEntries(
			SHELLS.map(([name, shell]) => {
				const r = Bun.spawnSync([shell, "-c", command], {
					cwd,
					env: { ...env, CLAUDE_PROJECT_DIR: project, GIT_CEILING_DIRECTORIES: root },
					stdin: Buffer.from(stdin),
					stdout: "pipe",
					stderr: "pipe",
				});
				return [name, r.exitCode];
			}),
		);
}

describe.skipIf(!canRunGuard)("the guard judges the edited file's checkout", () => {
	test(
		"a file outside any checkout is allowed while the session's checkout is on main",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "project"), "main");
				const run = await guardRunner(root, project);
				await mkdir(join(root, "outside"));
				expect(run(project, editOf(join(root, "outside", "notes.md")))).toEqual(everyShell(0));
			});
		},
		SLOW,
	);

	test(
		"a file in a checkout on main is blocked, including a new file in a new folder",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "project"), "main");
				const run = await guardRunner(root, project);
				expect(run(root, editOf(join(project, "README.md")))).toEqual(everyShell(2));
				expect(run(root, editOf(join(project, "new", "deep", "a.ts")))).toEqual(everyShell(2));
			});
		},
		SLOW,
	);

	test(
		"an unborn main is allowed unless allowUnbornBranch is false",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "project"), "main", { unborn: true });
				const edit = editOf(join(project, "src", "index.ts"));
				expect((await guardRunner(root, project))(project, edit)).toEqual(everyShell(0));
				const strict = await guardRunner(root, project, { allowUnbornBranch: false });
				expect(strict(project, edit)).toEqual(everyShell(2));
			});
		},
		SLOW,
	);

	test(
		"a worktree on a feature branch may be edited while the main checkout is on main",
		async () => {
			await withRoot(async (root) => {
				const { project, tree } = await checkoutWithWorktree(root);
				const run = await guardRunner(root, project);
				expect(run(project, editOf(join(tree, "src", "a.ts")))).toEqual(everyShell(0));
			});
		},
		SLOW,
	);

	test(
		"a session in a worktree cannot edit the main checkout while it is on main",
		async () => {
			await withRoot(async (root) => {
				const { project, tree } = await checkoutWithWorktree(root);
				const run = await guardRunner(root, project);
				expect(run(tree, editOf(join(project, "README.md")))).toEqual(everyShell(2));
			});
		},
		SLOW,
	);

	test(
		"input with no file path is judged from the working directory",
		async () => {
			await withRoot(async (root) => {
				const { project, tree } = await checkoutWithWorktree(root);
				const run = await guardRunner(root, project);
				for (const stdin of ["{}", "not json"]) {
					expect(run(project, stdin)).toEqual(everyShell(2));
					expect(run(tree, stdin)).toEqual(everyShell(0));
				}
			});
		},
		SLOW,
	);

	test(
		"a path with .. cannot walk out of the checkout",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "project"), "main");
				const run = await guardRunner(root, project);
				// join() would normalise the ".." away
				const sneaky = `${root}/nonexistent/../project/README.md`;
				expect(run(root, editOf(sneaky))).toEqual(everyShell(2));
			});
		},
		SLOW,
	);

	test(
		"without the helper the guard judges the working directory",
		async () => {
			await withRoot(async (root) => {
				const { project, tree } = await checkoutWithWorktree(root);
				const run = await guardRunner(root, project);
				await rm(join(project, ".claude", "hooks", "hook-input.cjs"));
				const edit = editOf(join(project, "README.md"));
				expect(run(project, edit)).toEqual(everyShell(2));
				expect(run(tree, edit)).toEqual(everyShell(0));
			});
		},
		SLOW,
	);

	test(
		"a checkout whose path contains a space is blocked on main",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "my project"), "main");
				const run = await guardRunner(root, project);
				expect(run(root, editOf(join(project, "src", "a.ts")))).toEqual(everyShell(2));
			});
		},
		SLOW,
	);

	test(
		"a detached HEAD is allowed",
		async () => {
			await withRoot(async (root) => {
				const project = await makeRepo(join(root, "project"), "main");
				runGit(project, ["checkout", "-q", "--detach"]);
				const run = await guardRunner(root, project);
				expect(run(project, editOf(join(project, "README.md")))).toEqual(everyShell(0));
			});
		},
		SLOW,
	);

	test(
		"every listed branch is protected and other branches are not",
		async () => {
			await withRoot(async (root) => {
				const onBranch = async (branch: string) => {
					const project = await makeRepo(join(root, branch.replace("/", "-")), branch);
					const run = await guardRunner(root, project, { protectedBranches: ["main", "master"] });
					return run(project, editOf(join(project, "README.md")));
				};
				expect(await onBranch("main")).toEqual(everyShell(2));
				expect(await onBranch("master")).toEqual(everyShell(2));
				expect(await onBranch("feature/x")).toEqual(everyShell(0));
			});
		},
		SLOW,
	);

	test(
		"the default config protects main only",
		async () => {
			await withRoot(async (root) => {
				const onBranch = async (branch: string) => {
					const project = await makeRepo(join(root, branch), branch);
					return (await guardRunner(root, project))(project, editOf(join(project, "README.md")));
				};
				expect(await onBranch("main")).toEqual(everyShell(2));
				expect(await onBranch("develop")).toEqual(everyShell(0));
			});
		},
		SLOW,
	);
});

describe("generating the guard", () => {
	test("reads the file path, finds the file's checkout and matches its branch", async () => {
		await withRoot(async (root) => {
			const command = await guardIn(root, { protectedBranches: ["main", "release/1.x"] });
			const lines = command.split("\n");
			expect(lines[0]).toBe("# claude-toolkit:protect-branch");
			expect(lines[1]).toBe('f="$(node "$CLAUDE_PROJECT_DIR/.claude/hooks/hook-input.cjs" path)"');
			expect(command).toContain(
				'top="$(git -C "$d" rev-parse --show-toplevel 2>/dev/null)" || exit 0',
			);
			expect(command).toContain('git -C "$top" rev-parse --verify -q HEAD >/dev/null || exit 0');
			expect(lines.at(-1)).toBe(
				`case "$(git -C "$top" branch --show-current)" in 'main'|'release/1.x') ${BLOCK} esac`,
			);
		});
	});

	test("allowUnbornBranch: false leaves out the HEAD check", async () => {
		await withRoot(async (root) => {
			const command = await guardIn(root, { allowUnbornBranch: false });
			expect(command).not.toContain("rev-parse --verify");
			expect(command).toContain(`in 'main') ${BLOCK} esac`);
		});
	});

	test("an empty protectedBranches list generates no guard", async () => {
		await withRoot(async (root) => {
			const settings = await settingsIn(root, { protectedBranches: [] });
			expect(settings.hooks.PreToolUse).toBeUndefined();
		});
	});

	test.each(SHELLS)("the guard parses as %s", async (_name, shell) => {
		await withRoot(async (root) => {
			const command = await guardIn(root, { protectedBranches: ["main", "release/1.x"] });
			const r = Bun.spawnSync([shell, "-n", "-c", command], { stderr: "pipe" });
			expect([r.exitCode, r.stderr.toString()]).toEqual([0, ""]);
		});
	});

	test.each([["main; rm -rf ~"], ["$(whoami)"], ["it's"], ["-main"], ["a\nb"], [""]])(
		"an invalid branch name %p is rejected by name",
		async (name) => {
			await withRoot(async (root) => {
				await expect(
					generate(
						root,
						{ stacks: [], packageManager: "bun", git: { protectedBranches: ["main", name] } },
						{ quiet: true, scaffold: false },
					),
				).rejects.toThrow(`Invalid branch name in git.protectedBranches: ${JSON.stringify(name)}`);
			});
		},
	);
});
