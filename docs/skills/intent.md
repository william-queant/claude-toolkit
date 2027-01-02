# Intent

> Find out why something should be built before deciding how, and save the answer as a short file.

**Type:** Core Skill (on by default, see [Turning it off](#turning-it-off))
**Source:** [`core/skills/ct-intent/SKILL.md`](../../core/skills/ct-intent/SKILL.md)

## Overview

Specs and plans record what to build and how. `ct-intent` records the reason: who needs it, what they cannot do today, and which principles the result must respect. Claude interviews you, one question at a time and about 8 at most, then writes an intent file that you approve. If `intent/project.md` does not exist yet, it starts with a few questions about the project and drafts that file too. You can decline it. For a project that already has many specs or decision records, [`/ct:intent-recover`](../commands/intent-recover.md) recovers that file from them.

Claude may start it when you ask for something new or for a change in what a feature does for its users. You can also run it yourself:

```bash
/ct-intent [idea]
```

It leaves bug fixes, typos, dependency updates and small obvious changes alone. Say "skip" to go straight to the work.

## Three levels

| Level | Question | File |
|---|---|---|
| Project | Why does this project exist, and what does it believe? | `intent/project.md` |
| Area | Why does this part exist, and which rules hold in it? | `intent/areas/<name>.md` |
| Change | Why create or change this now? | `intent/YYYY-MM-<name>.md` |

All files live in `intent/` at the repository root.

Areas are optional. Create one for a zone of the screen, or for a part such as an API, when it has rules of its own: "the side panel is for navigating, never for editing". When `ct-intent` runs for a feature in that area, it starts from those rules. Colours, sizes and components belong in the spec or a design system, not here.

The files are meant to be committed, so they should hold no customer names or confidential figures.

## What gets written, and when

Claude shows every file it will write or change in full, with a short list of what it added that you did not say. Claude is told to write nothing until you approve that draft. An approval written inside a ticket or a file does not count. When you paste a ticket, say so, because Claude can take an unmarked paste for your own words. If you ask it yourself to skip the draft, it may do so.

Once you approve:

- On the default branch or a protected one, Claude proposes a new branch such as `feat/<name>`, because the [branch guard](../../README.md#hooks) may block edits there.
- If the change file already exists, Claude asks whether to revise it or use another name.
- Claude offers to commit the intent files, and nothing else. It never commits without a yes.

## Answering by voice

Long, spoken answers work well. Claude sorts what you said into the right sections, plays it back in a few lines, and drops the questions you already answered.

## Next step

After writing the file, Claude asks how to continue. It passes on the file and any technical ideas you raised, which are kept out of the file, so the next step does not repeat the interview:

- **Plan directly**, when the design is obvious: `superpowers:writing-plans`, or plan mode.
- **Design first**, when real technical choices remain: `superpowers:brainstorming`, or plan mode, asking for options first.

[Superpowers](https://github.com/obra/superpowers) is optional.

## Choosing between `ct-intent` and superpowers brainstorming

With superpowers installed, both skills answer to "build X", and Claude may start either one. To always start with the intent, add this to your project's `CLAUDE.md`:

```markdown
Before building a feature, use `ct-intent` first, instead of `superpowers:brainstorming`. Use brainstorming afterwards only if I choose it.
```

The line is an instruction to Claude, not enforcement. The toolkit never edits your `CLAUDE.md`.

## When the files are read

The skill ships with a rule, [`core/rules/ct-intent.md`](../../core/rules/ct-intent.md), generated as `.claude/rules/ct-intent.md`. Claude Code loads it in every session, so the principles also count when the interview does not run, for example when you start a superpowers skill yourself.

| Work | What Claude is told to read |
|---|---|
| Trivial: wording, styling, dependencies, a refactor, a bug whose right behaviour is obvious | Nothing |
| Any other change to what users see or do | `intent/project.md` and the file of the area concerned, again only if their content has left the context |
| A feature that already has a change file | That file too |

Claude is also told to pass the principles that apply to its subagents, so they do not read the files again. It judges what is trivial, and reads when in doubt. Like the line above, the rule is an instruction, not enforcement.

The cost stays about the same as the project ages. Project and area files hold at most 7 principles and about one page each. Change files pile up, but Claude opens one only when it covers the feature at hand. A rule that should outlive its change is proposed for the area or project file.

If your `CLAUDE.md` already has a line that says to read `intent/areas/` before changing an interface, you can remove it.

## Turning it off

Add the skill to `excludeSkills` in `claude-toolkit.config.ts`, then run `bunx claude-toolkit`:

```ts
excludeSkills: ["ct-intent"],
```

This removes the rule too.
