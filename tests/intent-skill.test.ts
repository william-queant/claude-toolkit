import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const { evaluateSkill } = createRequire(import.meta.url)("../core/hooks/skill-eval.cjs");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const MIN_CONFIDENCE_SCORE = 3;
const SCORING = {
	keyword: 2,
	keywordPattern: 3,
	pathPattern: 4,
	directoryMatch: 5,
	intentPattern: 4,
	contentPattern: 3,
	contextPattern: 2,
};

describe("ct-intent suggestions", () => {
	const rule = JSON.parse(read("templates/skill-rules.base.json")).skills["ct-intent"];
	const suggested = (prompt: string) => {
		const match = evaluateSkill("ct-intent", rule, prompt, prompt.toLowerCase(), [], {
			scoring: SCORING,
		});
		return (match?.score ?? 0) >= MIN_CONFIDENCE_SCORE;
	};

	test.each([
		"I want to build an export feature",
		"Add a CSV export feature to the reports",
		"Let's create a new onboarding page",
		"we need to offer invoices in several currencies",
		"I'd like to add offline support",
		"Write an intent for the streak tracker",
		"Capture this as an intent",
		"New feature: offline mode, and make sure it is tested",
		"I have a feature idea",
		"Can we add a dark mode?",
		"Add the ability to share a report with my team",
		"Implement multi-currency support",
		"Users should be able to filter by date",
		"I was thinking we could let people invite guests",
		"Change how the checkout works for returning customers",
		"Add a leaderboard so players can compare test scores",
		"We should add a dark mode",
		"Build me a tool that imports bank statements",
		"It would be great if customers could track their order",
		"Can you make it possible to archive old projects?",
		"What if we let users export their data?",
	])("suggests it for: %s", (prompt) => {
		expect(suggested(prompt)).toBe(true);
	});

	test.each([
		"Fix the typo in the header",
		"There is a bug in the export",
		"I want to add a test for the parser",
		"Update the dependencies",
		"Rename this variable",
		"What does this function do?",
		"Create a migration for the users table",
		"Why does the build of the app fail in CI?",
		"How do I create a new screen in SwiftUI?",
		"Make the app faster to start",
		"Create a PR for this feature",
		"Add docs for the export feature",
		"I need to make sure the types are right",
		"We need to add the new version of zod",
		"What is the intent of this function?",
		"Review the new feature branch",
		"Add a new column to the orders table",
		"Add an endpoint for health checks",
		"Add a few comments here",
		"Add a null check before reading the user id",
	])("stays quiet for: %s", (prompt) => {
		expect(suggested(prompt)).toBe(false);
	});
});

describe("ct-intent content", () => {
	const skill = read("core/skills/ct-intent/SKILL.md");
	const templates = [...skill.matchAll(/```markdown\n([\s\S]*?)```/g)].map((match) => match[1]);
	const headings = (template = "") =>
		[...template.matchAll(/^## (.+)$/gm)].map((match) => match[1]);

	test("holds the project, area and change templates, in that order", () => {
		expect(templates.map(headings)).toEqual([
			["Purpose", "Philosophy", "What it is not"],
			["Purpose", "Principles", "What does not belong here"],
			[
				"Need",
				"Evidence",
				"Why now",
				"Expected outcome",
				"Principles that apply",
				"Constraints",
				"Out of scope",
				"Open questions",
			],
		]);
	});

	test("names the three paths", () => {
		for (const path of [
			"intent/project.md",
			"intent/areas/<name>.md",
			"intent/YYYY-MM-<name>.md",
		]) {
			expect(skill).toContain(path);
		}
	});

	test("hands over with superpowers and without it", () => {
		expect(skill).toContain("`superpowers:brainstorming`");
		expect(skill).toContain("`superpowers:writing-plans`");
		expect(skill).toContain("plan mode");
	});

	test("never commits without a yes", () => {
		expect(skill).toContain("Never commit without a yes.");
	});
});
