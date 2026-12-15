import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { detectStacks } from "../src/detect.ts";

async function detectIn(files: Record<string, string>) {
	const dir = await mkdtemp(join(tmpdir(), "ct-detect-all-"));
	try {
		for (const [rel, content] of Object.entries(files)) {
			const full = join(dir, rel);
			await mkdir(dirname(full), { recursive: true });
			await writeFile(full, content);
		}
		return detectStacks(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

test("a project with every marker detects all eleven stacks", async () => {
	const detected = await detectIn({
		"package.json": JSON.stringify({
			type: "module",
			dependencies: { "solid-js": "^1", "typesafe-i18n": "^5", "@capacitor/core": "^6" },
			devDependencies: {
				vite: "^5",
				"@vanilla-extract/css": "^1",
				"@playwright/test": "^1",
				storybook: "^8",
			},
		}),
		"Cargo.toml": '[package]\nname = "x"\n',
		"buf.yaml": "version: v2\n",
		"wrangler.toml": 'name = "x"\n',
	});
	expect(detected.map((d) => d.name).sort()).toEqual(
		[
			"capacitor",
			"cloudflare",
			"esnext",
			"i18n-typesafe",
			"playwright",
			"protobuf",
			"rust-wasm",
			"solidjs",
			"storybook",
			"vanilla-extract",
			"vite",
		].sort(),
	);
});

test("a nested proto file is reported with forward slashes", async () => {
	const detected = await detectIn({ "proto/a/b.proto": 'syntax = "proto3";\n' });
	expect(detected.find((d) => d.name === "protobuf")?.reason).toBe("found proto/a/b.proto");
});
