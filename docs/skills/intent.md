# Intent

> Find out why something should be built before deciding how, and save the answer as a short file.

**Type:** Core Skill (on by default, see [Turning it off](#turning-it-off))
**Source:** [`core/skills/ct-intent/SKILL.md`](../../core/skills/ct-intent/SKILL.md)

## Overview

Specs and plans record what to build and how. `ct-intent` records the reason: who needs it, what they cannot do today, and which principles the result must respect. Claude interviews you, one question at a time, then writes an intent file that you approve.

Claude starts it when you ask for something new or for a change in what a feature does for its users. You can also run it yourself:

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

Areas are optional. Create one for a zone of the screen, or for a part such as an API, when it has rules of its own: "the side panel is for navigating, never for editing". Every new feature in that area then starts from those rules. Colours, sizes and components belong in a design system, not here.

The files are meant to be committed, so they should hold no customer names or confidential figures.

## Answering by voice

Long, spoken answers work well. Claude sorts what you said into the right sections, plays it back in a few lines, and drops the questions you already answered.

## Next step

Once you approve the file, Claude asks how to continue and passes the file on, so the next step does not repeat the interview:

- **Plan directly**, when the design is obvious: `superpowers:writing-plans`, or plan mode.
- **Design first**, when real technical choices remain: `superpowers:brainstorming`, or plan mode.

[Superpowers](https://github.com/obra/superpowers) is optional.

## Choosing between `ct-intent` and superpowers brainstorming

With superpowers installed, both skills answer to "build X", and Claude may start either one. To always start with the intent, add this to your project's `CLAUDE.md`:

```markdown
Before building a feature, use `ct-intent` first, instead of `superpowers:brainstorming`. Use brainstorming afterwards only if I choose it.
```

## Applying area principles to small changes

Small changes skip the interview, so they skip the principles too. If you use area files, add this to your project's `CLAUDE.md`:

```markdown
Before changing the interface of an area described in `intent/areas/`, read its file and follow its principles.
```

Both lines are instructions to Claude, not enforcement. The toolkit never edits your `CLAUDE.md`.

## Turning it off

Add the skill to `excludeSkills` in `claude-toolkit.config.ts`, then run `bunx claude-toolkit`:

```ts
excludeSkills: ["ct-intent"],
```
