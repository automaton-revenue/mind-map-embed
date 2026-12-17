// Starts the real Obsidian on a made-up vault, with every file of it inside DIR, and hands over a page.
// Needs the unpacked app in DIR/app. Stops by itself the process it started.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PORT = 9347;
const ID = "a1b2c3d4e5f60718";

export async function startObsidian(dir, notes, { mobile = false } = {}) {
	dir = resolve(dir);
	const data = join(dir, "data");
	const vault = join(dir, "vault");
	for (const d of [data, vault]) rmSync(d, { recursive: true, force: true });
	const plugin = join(vault, ".obsidian", "plugins", "mind-map-embed");
	mkdirSync(plugin, { recursive: true });
	mkdirSync(data, { recursive: true });
	for (const f of ["main.js", "manifest.json", "styles.css"]) cpSync(f, join(plugin, f));
	writeFileSync(join(vault, ".obsidian", "community-plugins.json"), '["mind-map-embed"]');
	for (const [name, text] of Object.entries(notes)) writeFileSync(join(vault, name), text);
	writeFileSync(join(data, "obsidian.json"), JSON.stringify({ updateDisabled: true, vaults: { [ID]: { path: vault, ts: Date.now(), open: true } } }));
	const child = spawn(join(dir, "app", "Obsidian.exe"), [`--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--remote-debugging-address=127.0.0.1"], { stdio: "ignore" });
	const stop = () => {
		try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* already gone */ }
	};
	process.on("exit", stop);
	let browser;
	for (let i = 0; i < 60 && !browser; i++) {
		await new Promise((r) => setTimeout(r, 500));
		browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => undefined);
	}
	if (!browser) throw new Error("no answer from the app");
	if (!existsSync(join(data, "obsidian.log"))) { stop(); throw new Error("the app keeps its data somewhere else: stopped"); }
	const context = browser.contexts()[0];
	let page;
	for (let i = 0; i < 40 && !page; i++) {
		for (const p of context.pages()) if (await p.evaluate(() => !!window.app?.workspace?.layoutReady).catch(() => false)) page = p;
		if (!page) await new Promise((r) => setTimeout(r, 500));
	}
	if (!page) throw new Error("the vault did not open: " + context.pages().map((p) => p.url()).join(" "));
	return { browser, context, page, vault, data, stop, log: () => readFileSync(join(data, "obsidian.log"), "utf8") };
}
