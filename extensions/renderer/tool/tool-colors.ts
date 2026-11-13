import type { Theme, ThemeBg, ThemeColor } from "@earendil-works/pi-coding-agent";
import { backgroundAnsi, foregroundAnsi, parseColor } from "@earendil-works/pi-tui";
import { readFileSync } from "node:fs";
import { config } from "../../config/config.ts";

function loadPalette(appearance: "dark" | "light") {
	let json;
	try {
		json = JSON.parse(
			readFileSync(new URL(`../../../themes/cc-${appearance}.json`, import.meta.url), "utf8"),
		);
	} catch (cause) {
		throw new Error(`Unable to load bundled cc-${appearance} colors`, { cause });
	}
	return {
		success: parseColor(json.vars[json.colors.success] ?? json.colors.success),
		error: parseColor(json.vars[json.colors.error] ?? json.colors.error),
		toolSuccessBg: parseColor(json.vars[json.colors.toolSuccessBg] ?? json.colors.toolSuccessBg),
		toolErrorBg: parseColor(json.vars[json.colors.toolErrorBg] ?? json.colors.toolErrorBg),
	};
}

const palettes = { dark: loadPalette("dark"), light: loadPalette("light") };
const views = { tool: new WeakMap<Theme, Theme>(), diff: new WeakMap<Theme, Theme>() };

/** CC backgrounds apply only inside rich diffs, not to general tool cards. */
export function withToolColors<T extends Theme>(theme: T, scope: "tool" | "diff" = "tool"): T {
	if (!theme || config.mode === "off" || config.toolColorTheme !== "cc") return theme;
	const cached = views[scope].get(theme);
	if (cached) return cached as T;

	const overrideAnsi = (token: ThemeColor): string | undefined => {
		if (config.mode === "off" || config.toolColorTheme !== "cc") return undefined;
		let role: "success" | "error";
		if (token === "success" || token === "toolDiffAdded") role = "success";
		else if (token === "error" || token === "toolDiffRemoved") role = "error";
		else return undefined;
		const palette = palettes[theme.appearance === "light" ? "light" : "dark"];
		return foregroundAnsi(palette[role], theme.getColorMode?.() ?? "truecolor");
	};
	const overrideBackgroundAnsi = (token: ThemeBg): string | undefined => {
		if (scope !== "diff" || config.mode === "off" || config.toolColorTheme !== "cc")
			return undefined;
		if (token !== "toolSuccessBg" && token !== "toolErrorBg") return undefined;
		const palette = palettes[theme.appearance === "light" ? "light" : "dark"];
		return backgroundAnsi(palette[token], theme.getColorMode?.() ?? "truecolor");
	};
	const view = Object.create(theme, {
		fg: {
			value: (token: ThemeColor, text: string) => {
				const ansi = overrideAnsi(token);
				return ansi ? `${ansi}${text}\x1b[39m` : theme.fg(token, text);
			},
		},
		getFgAnsi: {
			value: (token: ThemeColor) =>
				overrideAnsi(token) ?? theme.getFgAnsi?.(token) ?? theme.fg(token, ""),
		},
		bg: {
			value: (token: ThemeBg, text: string) => {
				const ansi = overrideBackgroundAnsi(token);
				return ansi ? `${ansi}${text}\x1b[49m` : theme.bg(token, text);
			},
		},
		getBgAnsi: {
			value: (token: ThemeBg) =>
				overrideBackgroundAnsi(token) ?? theme.getBgAnsi?.(token) ?? theme.bg(token, ""),
		},
	}) as T;
	views[scope].set(theme, view);
	return view;
}
