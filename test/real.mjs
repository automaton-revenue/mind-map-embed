// Scenes in the real Obsidian: node test/real.mjs DIR  (DIR holds app/, see real-app.mjs). Pictures go to test/out.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { startObsidian } from "./real-app.mjs";

const filler = Array.from({ length: 400 }, (_, i) => `Line ${i} of a long text that fills the page.\n`).join("\n");
const GARDEN = "---\ntags: [a]\n---\n# Garden\n\n## Summer\n- Tomatoes\n  - Water daily\n  - Tie to a stake\n- Beans\n\n## Winter\n- Rest\n- Order seeds\n\n## Tools\n- Spade\n- Rake\n";
const block = (s) => "```mind-map-embed\n" + s + "\n```\n";
const HOME = `Before the map.\n\n${block("[[Garden plan]]")}\nAfter the map.\n`;
const notes = {
	"Garden plan.md": GARDEN,
	"Home.md": HOME,
	"Long.md": `Top\n\n${block("[[Garden plan]]")}\n${filler}`,
	"Wide.md": `Top\n\n${block("[[Big]]\nlevels: 5")}\n${filler}`,
	"Big.md": "# Big\n" + Array.from({ length: 12 }, (_, i) => `## Part ${i}\n` + Array.from({ length: 5 }, (_, j) => `- Item ${i}.${j} with a rather long text to make it wide\n  - below it, another long text that goes on\n    - and one more level here`).join("\n") + "\n").join(""),
	"Nested.md": "![[Home]]\n\n> [!note] In a callout\n> ```mind-map-embed\n> [[Garden plan#Winter]]\n> ```\n",
	"Empty.md": "Type here: ",
	"Wrong.md": block("[[No such note]]") + "\n" + block("[[Garden plan]]\nlevels: many"),
};
const only = process.argv[3];
const o = await startObsidian(process.argv[2], notes);
const { page, vault } = o;
const errors = [];
const watch = (p) => {
	p.on("console", (m) => { if (["error", "warning"].includes(m.type())) errors.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
	p.on("pageerror", (e) => errors.push(`thrown: ${e.stack?.slice(0, 400)}`));
};
watch(page);
let bad = 0, good = 0;
const check = (name, ok, seen = "") => {
	if (ok) good++; else bad++;
	console.log(`${ok ? "ok  " : "FAIL"} ${name}${seen === "" ? "" : "  -> " + JSON.stringify(seen)}`);
};
const wait = (ms = 600) => page.waitForTimeout(ms);
const read = (f) => readFileSync(join(vault, f), "utf8");
const open = async (name, mode = "live") => {
	await page.evaluate(async ([name, mode]) => {
		const leaf = app.workspace.getLeaf(false);
		await leaf.openFile(app.vault.getFileByPath(name), { active: true, state: { mode: mode === "read" ? "preview" : "source", source: mode === "source" } });
	}, [name, mode]);
	await wait(900);
};
const root = (mode) => page.locator(`.workspace-leaf.mod-active ${mode === "read" ? ".markdown-reading-view" : ".markdown-source-view"}`);
const node = (r, text) => r.locator(".mind-map-embed-node", { hasText: text }).first();
const where = () => page.evaluate(() => {
	const v = app.workspace.activeLeaf?.view;
	return { file: v?.file?.path, type: v?.getViewType(), line: v?.editor?.getCursor().line, text: v?.editor?.getLine(v.editor.getCursor().line), leaves: app.workspace.getLeavesOfType("markdown").length };
});
const scene = async (name, run) => {
	if (only && !name.includes(only)) return;
	console.log(`\n# ${name}`);
	try { await run(); } catch (e) { check(name, false, String(e.message).slice(0, 400)); await page.screenshot({ path: `test/out/real-fail-${bad}.png` }); }
	await page.keyboard.press("Escape");
};

const trust = page.getByText("Trust author and enable plugins");
if (await trust.count()) await trust.click();
await wait(1500);
await page.keyboard.press("Escape");
check("plugin is loaded", await page.evaluate(() => !!app.plugins.plugins["mind-map-embed"]));

for (const mode of ["live", "read"]) {
	await scene(`${mode}: draw and click`, async () => {
		await open("Home.md", mode);
		const r = root(mode);
		check("boxes", await r.locator(".mind-map-embed-node").count() === 12, await r.locator(".mind-map-embed-node").count());
		await page.screenshot({ path: `test/out/real-${mode}.png` });
		await node(r, "Winter").locator("> text").click();
		await wait(900);
		const w = await where();
		check("click opens the line in the note", w.file === "Garden plan.md", w);
		check("cursor on the line", mode === "read" || w.text === "## Winter", w.text);
	});
	await scene(`${mode}: click on a far line`, async () => {
		await open("Wide.md", mode);
		const svg = root(mode).locator(".mind-map-embed-frame svg").first();
		const b = await svg.boundingBox();
		for (let i = 0; i < 1; i++) {
			await page.mouse.move(b.x + 10, b.y + b.height - 10);
			await page.mouse.down();
			await page.mouse.move(b.x + 10, b.y + 10, { steps: 4 });
			await page.mouse.up();
		}
		const part = await node(root(mode), "Part 8").locator("> rect").boundingBox();
		check("the box is inside the frame", part.y > b.y && part.y + part.height < b.y + b.height, [part.y, b.y, b.height]);
		await page.mouse.click(part.x + part.width / 2, part.y + part.height / 2);
		await wait(1200);
		const seen = await page.evaluate(() => { const v = app.workspace.activeLeaf.view; const box = v.contentEl.getBoundingClientRect(); return { file: v.file.path, mode: v.getMode(), shown: [...v.contentEl.querySelectorAll("h2, .HyperMD-header-2")].filter((e) => { const r = e.getBoundingClientRect(); return r.height && r.top >= box.top && r.bottom <= box.bottom; }).map((e) => e.innerText) }; });
		check("the heading is on the screen", seen.file === "Big.md" && seen.shown.some((t) => t.includes("Part 8")), seen);
		check("view mode kept", (seen.mode === "preview") === (mode === "read"), seen.mode);
	});
	await scene(`${mode}: fold, drag, wheel`, async () => {
		await open("Home.md", mode);
		const r = root(mode);
		const before = await r.locator(".mind-map-embed-node").count();
		await node(r, "Summer").locator(".mind-map-embed-knob").click();
		await wait();
		const after = await r.locator(".mind-map-embed-node").count();
		check("circle folds, the map stays a map", after < before && after > 0, [before, after]);
		check("still the same note", (await where()).file === "Home.md");
		const svg = r.locator(".mind-map-embed-frame svg").first();
		const b = await svg.boundingBox();
		const place = () => svg.locator("> g").getAttribute("transform");
		const t0 = await place();
		await page.mouse.move(b.x + 20, b.y + b.height - 15);
		await page.mouse.down();
		await page.mouse.move(b.x + 60, b.y + b.height - 35, { steps: 5 });
		await page.mouse.up();
		await wait();
		const t1 = await place();
		check("drag moves the map", t0 !== t1, [t0, t1]);
		check("drag marks no text", await page.evaluate(() => getSelection().toString()) === "");
		const font = await page.evaluate(() => [app.vault.getConfig("baseFontSize"), devicePixelRatio].join());
		await page.keyboard.down("Control");
		await page.mouse.wheel(0, -100);
		await page.keyboard.up("Control");
		await wait();
		check("Ctrl and wheel zooms the map", (await place()) !== t1);
		check("and not the text of the app", font === await page.evaluate(() => [app.vault.getConfig("baseFontSize"), devicePixelRatio].join()), font);
		check("note unchanged", read("Home.md") === HOME);
	});
	await scene(`${mode}: keys`, async () => {
		await open("Empty.md", mode);
		await open("Home.md", mode);
		const r = root(mode);
		await r.locator(".mind-map-embed-frame svg").first().focus();
		await page.keyboard.press("ArrowRight");
		await page.keyboard.press("ArrowRight");
		const sel = await r.locator(".mind-map-embed-node.is-selected").first().getAttribute("data-label").catch(() => null);
		check("arrows move", sel === "Winter", sel);
		const n = await r.locator(".mind-map-embed-node").count();
		await page.keyboard.press("Space");
		await wait();
		check("space folds", await r.locator(".mind-map-embed-node").count() < n);
		await page.keyboard.press("Enter");
		await wait(900);
		check("enter opens", (await where()).file === "Garden plan.md", await where());
		check("notes unchanged", read("Home.md") === HOME && read("Garden plan.md") === GARDEN);
	});
	await scene(`${mode}: follows the note, folds stay`, async () => {
		await open("Home.md", mode);
		const r = root(mode);
		await node(r, "Summer").locator(".mind-map-embed-knob").click();
		const n = await r.locator(".mind-map-embed-node").count();
		await page.evaluate((t) => app.vault.modify(app.vault.getFileByPath("Garden plan.md"), t), GARDEN + "- Hose\n");
		await wait(1500);
		check("one more box", await r.locator(".mind-map-embed-node").count() === n + 1, [n, await r.locator(".mind-map-embed-node").count()]);
		check("Hose is there", await node(r, "Hose").count() === 1);
		await page.evaluate((t) => app.vault.modify(app.vault.getFileByPath("Garden plan.md"), t), GARDEN);
		await wait(1200);
	});
	await scene(`${mode}: scrolled away and back`, async () => {
		await open("Long.md", mode);
		const r = root(mode);
		await node(r, "Summer").locator(".mind-map-embed-knob").click();
		await wait();
		const n = await r.locator(".mind-map-embed-node").count();
		await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.applyScroll(400));
		await wait(1200);
		const gone = await r.locator(".mind-map-embed-node").count();
		await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.applyScroll(0));
		await wait(1200);
		const back = await r.locator(".mind-map-embed-node").count();
		check("fold survives scrolling", back === n, { n, gone, back });
	});
	await scene(`${mode}: wheel over the map scrolls the note`, async () => {
		await open("Long.md", mode);
		const r = root(mode);
		const b = await r.locator(".mind-map-embed-frame").first().boundingBox();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
		await page.mouse.wheel(0, 300);
		await wait();
		const s = await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.getScroll());
		check("note scrolled", s > 0, s);
		await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.applyScroll(0));
	});
}

await scene("nested, callout, wrong blocks", async () => {
	await open("Nested.md", "read");
	await page.screenshot({ path: "test/out/real-nested.png" });
	check("map in an embedded note and in a callout", await root("read").locator(".mind-map-embed").count() === 2, await root("read").locator(".mind-map-embed-node").count());
	await open("Nested.md", "live");
	check("the same in live preview", await root("live").locator(".mind-map-embed").count() === 2, await root("live").locator(".mind-map-embed-node").count());
	await open("Wrong.md", "read");
	console.log("    ", await root("read").locator(".mind-map-embed-message").allInnerTexts());
});

await scene("theme", async () => {
	await open("Home.md", "read");
	const fill = () => root("read").locator(".mind-map-embed-node > rect").first().evaluate((e) => getComputedStyle(e).fill);
	const light = await fill();
	await page.evaluate(() => { window.__css = 0; app.workspace.on("css-change", () => window.__css++); app.changeTheme("obsidian"); });
	await wait(900);
	const dark = await fill();
	check("colours follow", light !== dark, [light, dark]);
	check("css-change came", await page.evaluate(() => window.__css) > 0, await page.evaluate(() => window.__css));
	await page.screenshot({ path: "test/out/real-dark.png" });
	await page.evaluate(() => app.changeTheme("moonstone"));
	await wait();
});

await scene("settings", async () => {
	// Since some version before 1.15 the settings have a window of their own.
	await page.evaluate(() => { app.setting.open(); app.setting.openTabById("mind-map-embed"); });
	await wait(2000);
	let win = page;
	for (const p of o.context.pages()) if (await p.locator(".mod-settings").count()) win = p;
	await win.screenshot({ path: "test/out/real-settings.png" });
	const tab = win.locator(".vertical-tab-content").last();
	check("three sliders, one switch", await tab.locator("input[type=range]").count() === 3 && await tab.locator(".checkbox-container").count() === 1);
	await tab.locator(".checkbox-container").first().click();
	await wait(1200);
	const file = ".obsidian/plugins/mind-map-embed/data.json";
	check("saved", JSON.parse(read(file)).lists === false, read(file));
	check("in the plugin too", await page.evaluate(() => app.plugins.plugins["mind-map-embed"].settings.lists) === false);
	await open("Empty.md");
	await open("Home.md", "read");
	check("a map opened now has headings only", await root("read").locator(".mind-map-embed-node").count() === 4, await root("read").locator(".mind-map-embed-node").count());
	await tab.locator(".checkbox-container").first().click();
	await wait(900);
	await page.evaluate(() => app.setting.close());
	await wait(900);
	await open("Empty.md");
});

await scene("save as picture", async () => {
	await open("Home.md", "read");
	const r = root("read");
	for (const kind of ["SVG", "PNG"]) {
		await r.locator(".mind-map-embed").first().hover();
		await r.locator('button[aria-label="Save as picture"]').first().click();
		await wait();
		console.log("     menu:", (await page.locator(".menu").allInnerTexts()).join("|").replace(/\n/g, " / "));
		await page.locator(".menu-item", { hasText: kind }).first().click();
		await wait(1500);
	}
	const files = readdirSync(vault).filter((f) => /\.(svg|png)$/.test(f));
	check("both files written", files.length === 2, files);
	const png = files.find((f) => f.endsWith(".png"));
	if (png) {
		const b = readFileSync(join(vault, png));
		check("PNG has a size", b.readUInt32BE(16) > 200, [b.readUInt32BE(16), b.readUInt32BE(20), b.length]);
	}
});

await scene("tab with the map", async () => {
	await open("Garden plan.md");
	await page.evaluate(() => app.commands.executeCommandById("mind-map-embed:open"));
	await wait(1200);
	const map = page.locator('.workspace-leaf-content[data-type="mind-map-embed-view"]');
	check("map tab", await map.locator(".mind-map-embed-node").count() === 12, await map.locator(".mind-map-embed-node").count());
	await page.screenshot({ path: "test/out/real-tab.png" });
	await map.locator(".mind-map-embed-node", { hasText: "Tools" }).first().locator("> text").click();
	await wait(900);
	let w = await where();
	check("click goes to the open note, no new tab", w.text === "## Tools" && w.leaves === 1, w);
	await page.keyboard.press("End");
	await page.keyboard.type(" and pots");
	await wait(900);
	check("follows typing", await map.locator(".mind-map-embed-node", { hasText: "Tools and pots" }).count() > 0);
	await page.evaluate((t) => app.workspace.activeLeaf.view.editor.setValue(t), GARDEN);
	await wait(2500);
	await page.evaluate(async () => { const l = app.workspace.getLeavesOfType("markdown")[0]; await l.openFile(app.vault.getFileByPath("Big.md")); });
	await wait(900);
	check("follows the note", (await map.locator(".mind-map-embed-node").first().getAttribute("data-label")) === "Big");
	const titles = () => page.evaluate(() => { const l = app.workspace.getLeavesOfType("mind-map-embed-view")[0]; return [l.tabHeaderInnerTitleEl?.innerText, l.view.containerEl.querySelector(".view-header-title")?.innerText]; });
	check("titles name the note", (await titles()).every((t) => t === "Map of Big"), await titles());
	const covered = await map.locator(".mind-map-embed-toolbar button").evaluateAll((all) => all.filter((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).map((b) => { const r = b.getBoundingClientRect(); return b.getAttribute("aria-label") + " under " + document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.className; }));
	check("no button is covered", covered.length === 0, covered);
	await map.locator('button[aria-label="Stay with this note"]').click({ timeout: 4000 });
	await page.evaluate(async () => { const l = app.workspace.getLeavesOfType("markdown")[0]; await l.openFile(app.vault.getFileByPath("Garden plan.md")); });
	await wait(900);
	check("pin holds", (await map.locator(".mind-map-embed-node").first().getAttribute("data-label")) === "Big");
	const pin = map.locator('button[aria-label="Stay with this note"]');
	await pin.click();
	await wait(900);
	check("unpinned: back to the note I work on", (await map.locator(".mind-map-embed-node").first().getAttribute("data-label")) === "Garden", await map.locator(".mind-map-embed-node").first().getAttribute("data-label"));
	await page.evaluate(async () => { const l = app.workspace.getLeavesOfType("markdown")[0]; await l.openFile(app.vault.getFileByPath("Big.md"), { active: true }); });
	await wait(900);
	await pin.click();
	await wait(2500);
	await page.evaluate(async () => { await app.plugins.disablePlugin("mind-map-embed"); await app.plugins.enablePlugin("mind-map-embed"); });
	await wait(1500);
	const state = await page.evaluate(() => app.workspace.getLeavesOfType("mind-map-embed-view").map((l) => l.getViewState().state));
	check("after off and on: same note, still pinned", state[0]?.file === "Big.md" && state[0]?.pinned === true, state);
	await page.evaluate(() => app.workspace.getLeavesOfType("mind-map-embed-view").forEach((l) => l.detach()));
});

await scene("insert command", async () => {
	await open("Empty.md");
	await page.evaluate(() => { const e = app.workspace.activeLeaf.view.editor; e.setCursor(0, e.getLine(0).length); e.focus(); app.commands.executeCommandById("mind-map-embed:insert"); });
	await wait();
	await page.keyboard.type("Garden");
	await wait();
	await page.keyboard.press("Enter");
	await wait(2800);
	check("text of the block", read("Empty.md") === "Type here: \n```mind-map-embed\n[[Garden plan]]\n```\n", read("Empty.md"));
	check("drawn at once", await root("live").locator(".mind-map-embed-node").count() === 12, await root("live").locator(".mind-map-embed-node").count());
});

await scene("own window", async () => {
	const [pop] = await Promise.all([
		o.context.waitForEvent("page", { timeout: 15000 }),
		page.evaluate(async () => { const l = app.workspace.openPopoutLeaf(); await l.openFile(app.vault.getFileByPath("Home.md"), { state: { mode: "source", source: false } }); }),
	]);
	watch(pop);
	await pop.waitForTimeout(2000);
	const n = await pop.locator(".mind-map-embed-node").count();
	check("map in the other window", n === 12, n);
	await pop.locator(".mind-map-embed-node", { hasText: "Summer" }).first().locator(".mind-map-embed-knob").click();
	await pop.waitForTimeout(600);
	check("folds there", await pop.locator(".mind-map-embed-node").count() === 8, await pop.locator(".mind-map-embed-node").count());
	await pop.screenshot({ path: "test/out/real-window.png" });
	await page.evaluate(() => app.workspace.getLeavesOfType("markdown").filter((l) => l.view.containerEl.win !== window).forEach((l) => l.detach()));
	await wait();
});

await scene("pictures for the listing", async () => {
	const plan = `# Weekend garden\n\n## Spring\n- [x] Sow tomatoes indoors\n- [ ] Turn the compost\n- Prune the apple tree\n\n## Summer\n- Water\n  - Beds in the evening\n  - Pots twice a day\n- Pick beans\n- Net over the berries\n\n## Autumn\n- Plant garlic\n- Leaves on the beds\n`;
	const week = `The plan for the year lives in its own note. This map follows it.\n\n${block("[[Garden year]]")}\n## To do this week\n- Buy string for the beans\n- Ask Ola for garlic\n`;
	await page.evaluate(async ([plan, week]) => { await app.vault.create("Garden year.md", plan); await app.vault.create("This week.md", week); app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse(); }, [plan, week]);
	const cdp = await o.context.newCDPSession(page);
	await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
	await open("This week.md", "read");
	await page.mouse.move(600, 790);
	await wait(1200);
	await page.screenshot({ path: "images/map-in-a-note.png" });
	await open("Garden year.md");
	await page.evaluate(() => app.commands.executeCommandById("mind-map-embed:open"));
	await wait(1500);
	await page.screenshot({ path: "images/map-in-a-tab.png" });
	await page.evaluate(() => app.workspace.getLeavesOfType("mind-map-embed-view").forEach((l) => l.detach()));
	await cdp.send("Emulation.clearDeviceMetricsOverride");
	await wait();
});

await scene("phone", async () => {
	await page.evaluate(() => app.emulateMobile(true));
	await page.waitForTimeout(5000);
	const cdp = await o.context.newCDPSession(page);
	await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 780, deviceScaleFactor: 2, mobile: true });
	await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
	await wait(1500);
	const touch = async (points) => {
		const [first, ...rest] = points;
		await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: first[0], y: first[1] }] });
		for (const [x, y] of rest) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }); await page.waitForTimeout(16); }
		await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await wait(900);
	};
	const side = () => page.evaluate(() => ({ left: !app.workspace.leftSplit.collapsed, right: !app.workspace.rightSplit.collapsed }));
	const closeSides = async () => { await page.evaluate(() => { app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse(); }); await wait(700); };
	for (const mode of ["read", "live"]) {
		await open("Wide.md", mode);
		await closeSides();
		await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.applyScroll(0));
		await wait();
		const r = root(mode);
		const svg = r.locator(".mind-map-embed-frame svg").first();
		const b = await svg.boundingBox();
		await page.screenshot({ path: `test/out/real-phone-${mode}.png` });
		const place = () => svg.locator("> g").getAttribute("transform");
		const y = b.y + b.height / 2;
		const line = (x1, x2, y1 = y, y2 = y) => Array.from({ length: 12 }, (_, i) => [x1 + (x2 - x1) * i / 11, y1 + (y2 - y1) * i / 11]);
		const text = b.y + b.height + 35;
		await touch(line(100, 320, text, text));
		const control = await side();
		check(`${mode}: control, a swipe on text opens the sidebar`, control.left, control);
		await closeSides();
		const t0 = await place();
		await touch(line(300, 90));
		let s = await side();
		check(`${mode}: swipe left on the map moves the map only`, (await place()) !== t0 && !s.left && !s.right, { s, t0, t1: await place() });
		await closeSides();
		const t2 = await place();
		await touch(line(90, 300));
		s = await side();
		check(`${mode}: swipe right on the map moves the map only`, (await place()) !== t2 && !s.left && !s.right, { s, t2, t3: await place() });
		await closeSides();
		const scroll = () => page.evaluate(() => app.workspace.activeLeaf.view.currentMode.getScroll());
		const s0 = await scroll();
		await touch(line(200, 200, b.y + b.height - 60, b.y + 40));
		check(`${mode}: swipe up scrolls the note`, (await scroll()) > s0, [s0, await scroll()]);
		await page.evaluate(() => app.workspace.activeLeaf.view.currentMode.applyScroll(0));
		await wait();
		const n = await r.locator(".mind-map-embed-node").count();
		const k = await node(r, "Part 6").locator(".mind-map-embed-knob circle").boundingBox();
		await touch([[k.x + k.width / 2, k.y + k.height / 2]]);
		check(`${mode}: a tap on the circle folds`, await r.locator(".mind-map-embed-node").count() < n, [n, await r.locator(".mind-map-embed-node").count()]);
	}
	await open("Garden plan.md");
	await page.evaluate(() => app.commands.executeCommandById("mind-map-embed:open"));
	await wait(1500);
	await closeSides();
	await page.screenshot({ path: "test/out/real-phone-tab.png" });
	const buttons = page.locator('.workspace-leaf-content[data-type="mind-map-embed-view"] .mind-map-embed-toolbar button');
	const under = await buttons.evaluateAll((all) => all.filter((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).length);
	check("tab: no button is covered", await buttons.count() === 6 && under === 0, [await buttons.count(), under]);
	await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
	await cdp.send("Emulation.clearDeviceMetricsOverride");
	await page.evaluate(() => app.emulateMobile(false));
	await page.waitForTimeout(2500);
});

console.log(`\n${good} good, ${bad} bad. Messages of the app: ${errors.length}`);
for (const e of new Set(errors)) console.log("  ", e);
o.stop();
process.exit(bad ? 1 : 0);
