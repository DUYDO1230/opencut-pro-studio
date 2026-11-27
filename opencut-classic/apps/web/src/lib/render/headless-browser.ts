import { existsSync } from "node:fs";
import type { Page } from "playwright-core";

const BROWSER_CANDIDATE_PATHS = [
	"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
	"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
	"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
	"/usr/bin/chromium",
	"/usr/bin/chromium-browser",
	"/usr/bin/google-chrome",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

/** Locates an installed Chromium/Edge executable for deterministic WebGL/GSAP frame rendering. */
export function resolveHeadlessBrowserExecutablePath(): string | null {
	const envPath = process.env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
	if (envPath && existsSync(envPath)) {
		return envPath;
	}
	for (const candidate of BROWSER_CANDIDATE_PATHS) {
		if (existsSync(candidate)) {
			return candidate;
		}
	}
	return null;
}

/** Returns true when headless Chromium/Edge WebGL & GSAP rendering is permitted and available. */
export function canUseHeadlessBrowser(): boolean {
	if (process.env.OPENCUT_DISABLE_BROWSER_FX === "1") {
		return false;
	}
	return resolveHeadlessBrowserExecutablePath() !== null;
}

/**
 * Runs a callback inside an isolated headless Edge/Chromium WebGL page with
 * deterministic viewport sizing and guaranteed cleanup.
 */
export async function withHeadlessBrowserPage<T>({
	width,
	height,
	htmlContent,
	onBeforeLoad,
	fn,
}: {
	width: number;
	height: number;
	htmlContent: string;
	onBeforeLoad?: ({ page }: { page: Page }) => Promise<void>;
	fn: ({ page }: { page: Page }) => Promise<T>;
}): Promise<T> {
	const executablePath = resolveHeadlessBrowserExecutablePath();
	if (!executablePath) {
		throw new Error("No Chromium or Edge executable available for headless WebGL rendering");
	}

	const { chromium } = await import("playwright-core");
	const browser = await chromium.launch({
		executablePath,
		headless: true,
		args: [
			"--no-sandbox",
			"--disable-dev-shm-usage",
			"--enable-webgl",
			"--ignore-gpu-blocklist",
			"--use-gl=angle",
			"--use-angle=swiftshader-webgl",
		],
	});

	try {
		const context = await browser.newContext({
			viewport: { width, height },
			deviceScaleFactor: 1,
		});
		const page = await context.newPage();
		if (onBeforeLoad) {
			await onBeforeLoad({ page });
		}
		await page.setContent(htmlContent, { waitUntil: "load" });
		return await fn({ page });
	} finally {
		await browser.close().catch(() => undefined);
	}
}
