# /ct:intent-recover

> Recover the intent of an existing project from its documents, with the person who leads it.

**Type:** Command (slash command)
**Source:** [`core/commands/ct/intent-recover.md`](../../core/commands/ct/intent-recover.md)
**Pre-approved tools:** Read, Glob, Grep, `git ls-files`

## Usage

```bash
/ct:intent-recover
```

Run it in a project that already has specs, plans, decision records or a long git history, but no `intent/project.md`. Only you can start it: Claude never runs it on its own. For a new project, or a single feature, use [`ct-intent`](../skills/intent.md) instead.

The person who leads the project should answer, because the documents rarely settle everything.

## Workflow

1. **Inventory.** Claude lists the documents that may hold reasons, including those git ignores, and how many there are. You say which are authoritative and which are outdated. Claude waits for that answer before it reads further.
2. **Extract.** Claude collects reasons, principles and refusals, and sorts them:
   - **Stated:** a document says it. Claude shows the exact quote and its path, or the commit it comes from.
   - **Inferred:** at least two independent decisions suggest it.
   - **Conflicting:** two documents disagree, or the code disagrees with them.
3. **Agree.** You confirm the stated items as one list. Conflicts, inferences and gaps come one question at a time, about 8 at most for each file. "I don't know" is a valid answer: the point goes under Open questions.
4. **Draft and write.** Claude shows the whole file and is told to write it only after you approve it. It proposes a branch when the current one is protected, and offers to commit.
5. **Areas.** Claude proposes a short list of areas that have rules of their own. You pick, and each one goes through steps 3 and 4.

Each file is saved once approved, so you can stop after any of them. Run the command again later: it reads the files that exist and proposes amendments.

## What it writes

`intent/project.md` and `intent/areas/<name>.md`, in the same format as `ct-intent`, with two more sections at the end: Open questions, when some remain, and Sources, the list of documents the file relies on. Documents that git ignores are marked "(local)", and a path that names a customer or a person is left out.

It writes no intent for past changes and edits no existing document.

## Cost

Reading many documents uses many tokens. The inventory gives the number of documents, and of subagents if Claude needs some, before the reading starts. Marking documents as outdated is the simplest way to reduce it.

## If you exclude `ct-intent`

The command still works, but the rule that has Claude read the intent files ships with the skill. Without it, add this to your project's `CLAUDE.md`:

```markdown
Before changing what users see or do, read `intent/project.md` and the file in `intent/areas/` for that part, and follow their principles.
```
