import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Resolve the shared root workspace directory containing `custom_modules` and
 * `voice_studio`, walking parent directories safely across dev, test, and
 * Next.js `.next/standalone/apps/web` execution contexts.
 */
export function resolveWorkspaceRoot(): string {
	const envRoot = process.env.OPENCUT_WORKSPACE_ROOT?.trim();
	if (envRoot) {
		return path.resolve(envRoot);
	}

	let current = path.resolve(process.cwd());
	for (let i = 0; i < 10; i++) {
		if (existsSync(path.join(current, "custom_modules"))) {
			return current;
		}
		const parent = path.resolve(current, "..");
		if (parent === current) break;
		current = parent;
	}

	return path.resolve(process.cwd());
}
