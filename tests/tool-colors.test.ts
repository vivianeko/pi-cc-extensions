import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { after } from "node:test";
import { initTheme, ToolExecutionComponent } from "@earendil-works/pi-coding-agent";
import { Container, foregroundAnsi, parseColor } from "@earendil-works/pi-tui";

const previousDir = process.env.PI_CODING_AGENT_DIR;
const dir = mkdtempSync(join(tmpdir(), "ccstyle-tool-colors-"));
process.env.PI_CODING_AGENT_DIR = dir;
after(() => {
	if (previousDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = previousDir;
	rmSync(dir, { recursive: true, force: true });
});

const { config, normalizeConfig, formatConfigStatus } = await import(
	"../extensions/config/config.ts"
);
const { createCcstyleTool } = await import("../extensions/renderer/tool/ccstyle-tool.ts");
const { WriteExecutionMetadataStore } = await import("../extensions/renderer/tool/diff/index.ts");
const { showCcstylePanel } = await import("../extensions/config/panel.ts");
const { installToolGrouping } = await import("../extensions/renderer/tool/grouping.ts");
const { installDefaultMode } = await import("../extensions/renderer/default-mode.ts");
const { withToolColors } = await import("../extensions/renderer/tool/tool-colors.ts");
const { renderHeaderLines } = await import("../extensions/feature/shell/startup-header.ts");
const { resolveDiffPalette } = await import("../extensions/renderer/tool/diff/diff-palette.ts");
const { theme, setTerminalColors, loadThemeFromPath } = await import(
	new URL(
		"./modes/interactive/theme/theme.js",
		import.meta.resolve("@earendil-works/pi-coding-agent"),
	).href
);

function expectedAnsi(appearance: string, color: "green" | "red"): string {
	const json = JSON.parse(
		readFileSync(new URL(`../themes/cc-${appearance}.json`, import.meta.url), "utf8"),
	);
	return foregroundAnsi(parseColor(json.vars[color]), "truecolor");
}

function renderTool(name: string, isError = false): string {
	const metadata = new WriteExecutionMetadataStore();
	const tool = createCcstyleTool({ name }, metadata, name);
	const args =
		name === "write" ? { path: "sample.ts", content: "const x = 2;" } : { path: "sample.ts" };
	const context = { toolCallId: `color-${name}-${isError}`, state: {}, args, expanded: true };
	const result = {
		content: [{ type: "text", text: "Finished" }],
		details: { diff: "@@ -1 +1 @@\n-const x = 1;\n+const x = 2;" },
	};
	if (name === "write")
		metadata.set(context.toolCallId, {
			fileExistedBeforeWrite: true,
			previousContent: "const x = 1;",
		});
	const body = tool.renderResult(result, { expanded: true, isError }, theme, context);
	const title = tool.renderCall(args, theme, context);
	return (
		name === "edit" || name === "write"
			? body.render(100)
			: [...title.render(100), ...body.render(100)]
	).join("\n");
}

test("dark CC diffs match shared backgrounds and decorations without changing the theme", () => {
	const original = { ...config };
	Object.assign(config, { mode: "on", toolColorTheme: "cc" });
	try {
		initTheme("dark");
		const before = { ...theme.colors };
		assert.deepEqual(resolveDiffPalette(withToolColors(theme, "diff")), {
			addRowBgAnsi: "\x1b[48;2;30;46;30m",
			removeRowBgAnsi: "\x1b[48;2;50;30;30m",
			addEmphasisBgAnsi: "\x1b[48;2;49;94;49m",
			removeEmphasisBgAnsi: "\x1b[48;2;129;59;59m",
		});
		const diff = withToolColors(theme, "diff");
		assert.equal(diff.getFgAnsi("success"), "\x1b[38;2;88;201;88m");
		assert.equal(diff.getFgAnsi("error"), "\x1b[38;2;237;112;112m");
		assert.equal(withToolColors(theme).getFgAnsi("success"), expectedAnsi("dark", "green"));
		assert.equal(withToolColors(theme).getFgAnsi("error"), expectedAnsi("dark", "red"));
		assert.notDeepEqual(
			resolveDiffPalette(withToolColors(theme)),
			resolveDiffPalette(withToolColors(theme, "diff")),
		);
		config.mode = "off";
		assert.deepEqual(resolveDiffPalette(withToolColors(theme, "diff")), resolveDiffPalette(theme));
		assert.deepEqual(theme.colors, before);
	} finally {
		Object.assign(config, original);
	}
});

test("only CC Dark is exposed as a selectable bundled theme", () => {
	const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
	assert.deepEqual(manifest.pi.themes, ["./themes/cc-dark.json"]);
	const palette = JSON.parse(readFileSync(new URL("../themes/cc-dark.json", import.meta.url), "utf8"));
	assert.equal(palette.colors.userMessageBg, "#33373c");
	for (const token of ["toolPendingBg", "toolSuccessBg", "toolErrorBg"]) {
		assert.equal(palette.colors[token], "#2d3136");
	}
	for (const name of ["cc-dark-hc", "cc-light-hc"]) {
		assert.throws(() => readFileSync(new URL(`../themes/${name}.json`, import.meta.url)), {
			code: "ENOENT",
		});
	}
});

test("CC Dark uses Silver UI accents without recoloring syntax or panels", () => {
	const current = loadThemeFromPath(
		fileURLToPath(new URL("../themes/cc-dark.json", import.meta.url)),
		"truecolor",
	);
	for (const token of [
		"accent", "borderAccent", "customMessageLabel", "mdLink", "mdCode",
		"thinkingLow", "thinkingMedium",
	] as const) {
		assert.equal(current.getFgAnsi(token), "\x1b[38;2;166;197;209m", token);
	}
	for (const token of ["mdHeading", "mdListBullet", "thinkingHigh", "thinkingXhigh", "thinkingMax"] as const) {
		assert.equal(current.getFgAnsi(token), "\x1b[38;2;233;238;241m", token);
	}
	for (const token of ["border", "scrollbarThumb", "mdCodeBlockBorder", "mdQuoteBorder", "mdHr"] as const) {
		assert.equal(current.getFgAnsi(token), "\x1b[38;2;99;113;123m", token);
	}
	for (const token of ["borderMuted", "scrollbarTrack"] as const) {
		assert.equal(current.getFgAnsi(token), "\x1b[38;2;130;142;149m", token);
	}
	assert.equal(current.getBgAnsi("selectedBg"), "\x1b[48;2;60;72;81m");
	assert.equal(current.getFgAnsi("syntaxString"), "\x1b[38;2;165;214;255m");
	assert.equal(current.getFgAnsi("syntaxNumber"), "\x1b[38;2;121;192;255m");
	assert.equal(current.getBgAnsi("userMessageBg"), "\x1b[48;2;51;55;60m");
	assert.equal(current.getBgAnsi("toolSuccessBg"), "\x1b[48;2;45;49;54m");
	assert.equal(current.getBgAnsi("customMessageBg"), "\x1b[48;2;22;35;58m");
	for (const width of [40, 120]) {
		const output = renderHeaderLines(width, current).join("\n");
		if (width >= 48) {
			assert.ok(output.includes("\x1b[38;2;166;197;209m"), "startup header must use Silver");
		}
		for (const match of output.matchAll(/\x1b\[38;2;(\d+);(\d+);(\d+)m/g)) {
			const channels = match.slice(1).map(Number);
			assert.ok(Math.max(...channels) - Math.min(...channels) <= 50, "startup logo and text must retain Silver's muted colors");
		}
	}
});

test("tool color configuration is opt-in, validated, and visible in status", () => {
	assert.equal(normalizeConfig({}).toolColorTheme, "theme");
	assert.equal(normalizeConfig({ toolColorTheme: "cc" }).toolColorTheme, "cc");
	assert.equal(normalizeConfig({ toolColorTheme: "unknown" }).toolColorTheme, "theme");
	assert.match(formatConfigStatus(normalizeConfig({ toolColorTheme: "cc" })), /toolColors=cc/);
});

test("CC colors follow live theme appearance for tool statuses and edit/write diffs", () => {
	const original = { ...config };
	Object.assign(config, {
		mode: "on",
		toolColorTheme: "cc",
		diffViewMode: "unified",
		writeDiffCollapsedLines: 10,
	});
	try {
		for (const appearance of ["dark", "light", "dark"]) {
			const light = appearance === "light";
			setTerminalColors({
				background: { r: light ? 255 : 16, g: light ? 255 : 16, b: light ? 255 : 16 },
				foreground: { r: light ? 24 : 224, g: light ? 24 : 224, b: light ? 24 : 224 },
			});
			initTheme("system");
			assert.equal(theme.appearance, appearance);
			const originalColors = { ...theme.colors };
			const green = expectedAnsi(appearance, "green");
			const red = expectedAnsi(appearance, "red");
			const ccTheme = loadThemeFromPath(
				fileURLToPath(new URL(`../themes/cc-${appearance}.json`, import.meta.url)),
				"truecolor",
			);
			const diffBackgrounds = resolveDiffPalette(withToolColors(ccTheme, "diff"));
			assert.ok(renderTool("bash").includes(`${green}✓`), `${appearance} success icon`);
			assert.ok(renderTool("bash", true).includes(`${red}✗`), `${appearance} error icon`);
			for (const name of ["edit", "write"]) {
				const output = renderTool(name);
				assert.ok(
					output.includes(light ? green : "\x1b[38;2;88;201;88m"),
					`${appearance} ${name} additions`,
				);
				assert.ok(
					output.includes(light ? red : "\x1b[38;2;237;112;112m"),
					`${appearance} ${name} deletions`,
				);
				for (const [role, ansi] of Object.entries(diffBackgrounds)) {
					assert.ok(output.includes(ansi), `${appearance} ${name} ${role} matches CC`);
				}
				assert.match(output, /const/);
			}
			const view = withToolColors(theme);
			assert.equal(view.getFgAnsi("toolDiffAdded"), green);
			assert.equal(view.getFgAnsi("toolDiffRemoved"), red);
			assert.equal(view.fg("text", "text"), theme.fg("text", "text"));
			for (const slot of [
				"toolPendingBg",
				"toolSuccessBg",
				"toolErrorBg",
				"userMessageBg",
			] as const) {
				assert.equal(view.bg(slot, "background"), theme.bg(slot, "background"));
			}
			assert.deepEqual(theme.colors, originalColors, "the underlying theme is never modified");
		}
	} finally {
		Object.assign(config, original);
	}
});

test("the native tool component receives CC diff backgrounds without recoloring its card", () => {
	const original = { ...config };
	Object.assign(config, { mode: "on", toolColorTheme: "cc", diffViewMode: "unified" });
	const hooks = installDefaultMode(new WriteExecutionMetadataStore());
	try {
		for (const appearance of ["dark", "light"]) {
			const light = appearance === "light";
			setTerminalColors({
				background: { r: light ? 255 : 16, g: light ? 255 : 16, b: light ? 255 : 16 },
				foreground: { r: light ? 24 : 224, g: light ? 24 : 224, b: light ? 24 : 224 },
			});
			initTheme("system");
			const originalBackground = theme.getBgAnsi("toolSuccessBg");
			const component = new ToolExecutionComponent(
				"edit",
				`native-${appearance}`,
				{ path: "sample.ts", edits: [{ oldText: "const x = 1;", newText: "const x = 2;" }] },
				{},
				undefined,
				{ theme, requestRender() {} } as any,
				process.cwd(),
			);
			component.updateResult({
				content: [{ type: "text", text: "Finished" }],
				details: { diff: "@@ -1 +1 @@\n-const x = 1;\n+const x = 2;" },
				isError: false,
			});
			const output = component.render(100).join("\n");
			const ccTheme = loadThemeFromPath(
				fileURLToPath(new URL(`../themes/cc-${appearance}.json`, import.meta.url)),
				"truecolor",
			);
			for (const [role, ansi] of Object.entries(
				resolveDiffPalette(withToolColors(ccTheme, "diff")),
			)) {
				assert.ok(output.includes(ansi), `${appearance} native ${role} matches CC`);
			}
			assert.equal(theme.getBgAnsi("toolSuccessBg"), originalBackground);
			assert.equal(withToolColors(theme).getBgAnsi("toolSuccessBg"), originalBackground);
		}
	} finally {
		hooks.shutdown();
		Object.assign(config, original);
	}
});

test("theme colors and off mode retain the original tool rendering", () => {
	const original = { ...config };
	initTheme("dark");
	try {
		Object.assign(config, { mode: "on", toolColorTheme: "theme" });
		assert.equal(withToolColors(theme), theme);
		assert.ok(renderTool("bash").includes("\x1b[38;2;80;220;100m✓"));
		config.mode = "off";
		const originalTool = {
			renderCall: (_args: any, current: any) => ({
				render: () => [current.fg("success", "native")],
			}),
		};
		const tool = createCcstyleTool(originalTool, new WriteExecutionMetadataStore(), "bash");
		Object.assign(config, { toolColorTheme: "cc" });
		assert.deepEqual(tool.renderCall({}, theme, {}).render(100), [theme.fg("success", "native")]);
	} finally {
		Object.assign(config, original);
	}
});

test("grouped tool success and failure indicators use CC colors", () => {
	const original = { ...config };
	Object.assign(config, { mode: "on", toolColorTheme: "cc" });
	initTheme("dark");
	const hooks = installToolGrouping(() => true);
	hooks.setTheme(theme);
	try {
		const parent = new Container();
		for (const [id, isError] of [
			["ok", false],
			["failed", true],
		] as const) {
			const tool = new ToolExecutionComponent(
				"bash",
				id,
				{ command: "test" },
				{},
				undefined,
				{ theme, requestRender() {} } as any,
				process.cwd(),
			);
			tool.markExecutionStarted();
			tool.updateResult({ content: [], isError });
			parent.addChild(tool);
		}
		const output = parent.render(100).join("\n");
		assert.ok(output.includes(`${expectedAnsi("dark", "green")}✓`));
		assert.ok(output.includes(`${expectedAnsi("dark", "red")}✗`));
	} finally {
		hooks.shutdown();
		Object.assign(config, original);
	}
});

test("Style panel persists Tool colors without switching the base theme", async () => {
	const original = { ...config };
	initTheme("system");
	Object.assign(config, { toolColorTheme: "theme" });
	let panel!: { handleInput(data: string): void; render(width: number): string[] };
	const ctx = {
		mode: "tui",
		hasUI: true,
		ui: {
			notify() {},
			custom(build: Function) {
				return new Promise<void>((resolve) => {
					panel = build({ requestRender() {} }, theme, {}, resolve);
				});
			},
		},
	};
	const closed = showCcstylePanel(ctx, { applyStyleMode() {}, refreshCurrentTranscript() {} });
	try {
		assert.match(panel.render(120).join("\n"), /Tool colors/);
		panel.handleInput("\x1b[B");
		panel.handleInput("\x1b[B");
		panel.handleInput(" ");
		assert.equal(config.toolColorTheme, "cc");
		assert.equal(
			JSON.parse(readFileSync(join(dir, "pi-cc-extensions.json"), "utf8")).toolColorTheme,
			"cc",
		);
		assert.equal(theme.name, "system");
	} finally {
		panel.handleInput("\x1b");
		await closed;
		Object.assign(config, original);
	}
});
