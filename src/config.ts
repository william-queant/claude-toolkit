/**
 * Entry for claude-toolkit.config.ts. Types only, so a strict type-check never reaches Node or Bun code.
 */
import type { ClaudeToolkitConfig } from "./types.js";

export type {
	ClaudeToolkitConfig,
	GitConfig,
	HookConfig,
	ProjectInfo,
	StackName,
} from "./types.js";

/**
 * Define a claude-toolkit configuration with full type safety.
 *
 * @example
 * ```ts
 * import { defineConfig } from "claude-toolkit/config";
 *
 * export default defineConfig({ stacks: ["cloudflare"], packageManager: "bun" });
 * ```
 */
export function defineConfig(config: ClaudeToolkitConfig): ClaudeToolkitConfig {
	return config;
}
